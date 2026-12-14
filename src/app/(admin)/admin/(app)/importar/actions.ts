"use server";

import { revalidatePath } from "next/cache";
import { generateKeyBetween } from "fractional-indexing";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/permissions";
import { audit } from "@/lib/auth/audit";
import { uniqueSlug } from "@/lib/content/unique-slug";
import { enqueueImport, enqueueImportImprove } from "@/lib/jobs/boss";
import { parseLog } from "./status";
import type { ProposedNode, ContentItem } from "@/lib/importer/structure";
import { newId, type Block, type BlockDoc } from "@/lib/blocks/schema";
import { blocksToText } from "@/lib/blocks/serialize";
import { docTemConteudo } from "@/lib/blocks/empty";
import type { Json } from "@/lib/database.types";
import { proposeLayoutQuestions } from "@/lib/importer/questions";
import { extensaoAceita, MAX_UPLOAD_BYTES } from "@/lib/importer/file-guard";
import type { LayoutQuestion } from "@/lib/importer/question-schema";
import { getSessionUser } from "@/lib/auth/permissions";
import { limparHtmlParaImport } from "@/lib/ai/web-fetch";
import { buscarPaginaRobusta } from "@/lib/capture/fetch-robusto";
import { webFetchPolicy } from "@/lib/ai/web-fetch-policy";

export type ImportResult =
  | {
      ok: true;
      id?: string;
      improving?: boolean;
      /** Onde o conteúdo entrou: o diretório criado/escolhido (null = raiz). */
      destino?: { nodeId: string | null; spaceId: string };
    }
  | { ok: false; error: string };

/** Cria o job de importação (arquivo já subido ao bucket) e enfileira. */
export async function createImportJob(input: {
  spaceId: string;
  sourceFile: string;
  originalName: string;
  mime: string;
  sizeBytes: number;
  targetParentId?: string | null;
  /** Planilha COM FLUXOGRAMAS: "pdf"/"image" interpreta via LibreOffice + visão. */
  flowRender?: "pdf" | "image" | null;
}): Promise<ImportResult> {
  try {
    await requirePermission("content.import", input.spaceId);
  } catch {
    return { ok: false, error: "Sem permissão para importar." };
  }
  if (!extensaoAceita(input.originalName)) {
    return { ok: false, error: "Tipo de arquivo não permitido." };
  }
  if (input.sizeBytes > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `Arquivo muito grande (máx. ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB).` };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: job, error } = await supabase
    .from("import_jobs")
    .insert({
      space_id: input.spaceId,
      source_file: input.sourceFile,
      original_name: input.originalName,
      mime: input.mime,
      size_bytes: input.sizeBytes,
      target_parent_id: input.targetParentId ?? null,
      created_by: user?.id ?? null,
      status: "queued",
      flow_render: input.flowRender === "pdf" || input.flowRender === "image" ? input.flowRender : null,
    })
    .select("id")
    .single();
  if (error || !job) return { ok: false, error: `Falha: ${error?.message}` };

  try {
    await enqueueImport(job.id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await supabase
      .from("import_jobs")
      .update({ status: "error", error: `Fila indisponível: ${msg}` })
      .eq("id", job.id);
    return { ok: false, error: `Fila indisponível (worker rodando?): ${msg}` };
  }

  await audit({ action: "content.import_start", entityType: "import_job", entityId: job.id, spaceId: input.spaceId });
  revalidatePath("/admin/importar");
  return { ok: true, id: job.id };
}

/**
 * Importa a partir de uma URL: busca a página (trava SSRF), limpa o HTML
 * mantendo a estrutura, sobe ao bucket `imports` e cria um job normal — daí em
 * diante é o mesmo pipeline de qualquer arquivo (extração → estrutura → prévia).
 */
export async function createUrlImportJob(input: {
  spaceId: string;
  url: string;
  targetParentId?: string | null;
}): Promise<ImportResult> {
  if (!(await getSessionUser())) {
    return { ok: false, error: "Sua sessão expirou. Recarregue a página (F5) e entre de novo." };
  }
  try {
    await requirePermission("content.import", input.spaceId);
  } catch {
    return { ok: false, error: "Sem permissão para importar." };
  }
  if (!(await webFetchPolicy()).authoring) {
    return { ok: false, error: "O acesso à web para autoria está desligado (Inteligência artificial › Acesso à web)." };
  }
  let u: URL;
  try {
    u = new URL(input.url.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error();
  } catch {
    return { ok: false, error: "Informe uma URL http(s) válida." };
  }

  // Fetch robusto: cai para navegador real se o site tiver proteção anti-bot.
  const r = await buscarPaginaRobusta(u.toString(), { incluirHtml: true });
  if (!r.ok) return { ok: false, error: `Não consegui acessar a página (${r.motivo}).` };

  const html = limparHtmlParaImport(r.pagina.html ?? `<body>${r.pagina.texto}</body>`, r.pagina.url);
  const bytes = new TextEncoder().encode(html);
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    return { ok: false, error: "A página é grande demais para importar." };
  }

  const nomeBase = (r.pagina.titulo || u.hostname).replace(/[^\w.-]+/g, "_").slice(0, 80) || "pagina";
  const originalName = `${nomeBase}.html`;
  const supabase = await createClient();
  const path = `${input.spaceId}/${Date.now()}-url-${nomeBase}.html`;
  const { error: upErr } = await supabase.storage
    .from("imports")
    .upload(path, bytes, { contentType: "text/html" });
  if (upErr) return { ok: false, error: `Falha ao guardar a página: ${upErr.message}` };

  return createImportJob({
    spaceId: input.spaceId,
    sourceFile: path,
    originalName,
    mime: "text/html",
    sizeBytes: bytes.byteLength,
    targetParentId: input.targetParentId ?? null,
  });
}

/** Converte os itens de conteúdo em um documento de blocos v2. */
function toBlocks(content: ContentItem[], images: string[]): BlockDoc {
  const blocks: Block[] = content.map((c) =>
    c.type === "p"
      ? { id: newId(), type: "paragraph", text: c.text ? [{ text: c.text }] : [] }
      : c.type === "h"
        ? { id: newId(), type: "heading", data: { level: c.level >= 3 ? 3 : 2 }, text: [{ text: c.text }] }
        : { id: newId(), type: "image", data: { src: images[c.image] ?? "", alt: "", caption: "" } },
  );
  return { version: 2, blocks: blocks.length ? blocks : [{ id: newId(), type: "paragraph", text: [] }] };
}

async function insertProposed(
  supabase: Awaited<ReturnType<typeof createClient>>,
  spaceId: string,
  parentId: string | null,
  node: ProposedNode,
  images: string[],
  prevPos: string | null,
  /** Ids criados, na ordem — usados para desfazer se a materialização falhar. */
  criados: string[],
): Promise<string | null> {
  const isFolder = node.children.length > 0;
  // FOLHA VAZIA (título sem corpo, ou só parágrafos vazios) = artefato da
  // estruturação da IA — o corpo foi para outro nó / o título ficou duplicado.
  // NÃO cria artigo vazio: pula o nó e devolve `prevPos` para os irmãos manterem
  // a ordem. (Só folhas; pasta sem corpo continua válida como agrupador.)
  let leafDoc: BlockDoc | null = null;
  if (!isFolder) {
    leafDoc = node.blocks ?? toBlocks(node.content, images);
    if (!docTemConteudo(leafDoc)) return prevPos;
  }
  const type = isFolder ? "folder" : "article";
  const position = generateKeyBetween(prevPos, null);
  // Slug legível e único no destino (antes usava sufixo aleatório, que sujava a URL).
  const slug = await uniqueSlug(supabase, spaceId, parentId, node.title || "sem-titulo");

  const { data: created, error } = await supabase
    .from("nodes")
    .insert({
      space_id: spaceId,
      parent_id: parentId,
      type,
      title: node.title || "Sem título",
      slug,
      position,
    })
    .select("id")
    .single();
  if (error || !created) throw new Error(error?.message ?? "insert falhou");
  criados.push(created.id);

  if (!isFolder && leafDoc) {
    // Conteúdo rico da Passa B (node.blocks) vence; senão, parágrafos/imagens.
    const texto = blocksToText(leafDoc.blocks);
    await supabase.from("articles").insert({
      node_id: created.id,
      content_json: leafDoc as unknown as Json,
      content_text: texto,
      excerpt: texto.slice(0, 200),
    });
  } else if (node.content.length > 0) {
    // Pasta com corpo → cria um artigo "Visão geral" com o corpo (rico, se houver).
    await insertProposed(
      supabase,
      spaceId,
      created.id,
      { title: "Visão geral", content: node.content, children: [], blocks: node.blocks },
      images,
      null,
      criados,
    );
  }

  // Filhos.
  let childPrev: string | null = node.content.length > 0 ? generateKeyBetween(null, null) : null;
  for (const child of node.children) {
    childPrev = await insertProposed(
      supabase,
      spaceId,
      created.id,
      child,
      images,
      childPrev,
      criados,
    );
  }

  return position;
}

/** Destino escolhido na confirmação da importação. */
export type ImportTarget = {
  /** Documentação (espaço) de destino. */
  spaceId: string;
  /** Pasta onde pendurar; null = raiz da documentação. */
  parentId: string | null;
  /** Se preenchido, cria esta pasta no destino e pendura TUDO dentro dela. */
  newFolderTitle?: string | null;
};

/** Materializa a árvore proposta (possivelmente editada) na árvore real. */
export async function materializeImport(
  jobId: string,
  editedTree?: ProposedNode[],
  target?: ImportTarget,
  opcoes?: {
    /** Depois de criar a árvore, a IA reformata o layout de TODOS os artigos
     *  (fase 'improving', no worker — pode levar minutos num documento grande). */
    melhorarLayout?: boolean;
    /** Direção do autor (diretivas das perguntas de layout, uma por linha). */
    direcaoLayout?: string;
  },
): Promise<ImportResult> {
  const supabase = await createClient();
  const { data: job } = await supabase
    .from("import_jobs")
    .select("space_id, target_parent_id, result_tree, status")
    .eq("id", jobId)
    .single();
  if (!job) return { ok: false, error: "Job não encontrado." };

  // Destino: o escolhido na tela vence o que ficou gravado no job.
  const spaceId = target?.spaceId ?? job.space_id;
  const baseParentId = target?.parentId ?? job.target_parent_id ?? null;

  try {
    // Precisa poder importar no job E criar conteúdo na documentação destino.
    await requirePermission("content.import", job.space_id);
    await requirePermission("content.create", spaceId);
  } catch {
    return { ok: false, error: "Sem permissão para importar nesta documentação." };
  }

  // O pai precisa pertencer à documentação destino (evita árvore inconsistente).
  if (baseParentId) {
    const { data: parent } = await supabase
      .from("nodes")
      .select("id, type, space_id")
      .eq("id", baseParentId)
      .maybeSingle();
    if (!parent || parent.space_id !== spaceId) {
      return { ok: false, error: "A pasta de destino não pertence à documentação escolhida." };
    }
    if (parent.type !== "folder") {
      return { ok: false, error: "O destino precisa ser uma pasta." };
    }
  }

  const stored = job.result_tree as { tree: ProposedNode[]; images: string[] } | null;
  const tree = editedTree ?? stored?.tree ?? [];
  const images = stored?.images ?? [];
  if (tree.length === 0) return { ok: false, error: "Nada a importar." };

  if (job.status !== "preview") {
    return {
      ok: false,
      error:
        job.status === "done"
          ? "Esta importação já foi concluída."
          : `Importação não está pronta para materializar (status: ${job.status}).`,
    };
  }

  // Trava otimista: só um chamador consegue sair de 'preview'. Sem isso, duplo
  // clique ou reload da página re-executava a inserção e duplicava a árvore.
  const { data: travado } = await supabase
    .from("import_jobs")
    .update({ status: "importing" })
    .eq("id", jobId)
    .eq("status", "preview")
    .select("id");
  if (!travado?.length) {
    return { ok: false, error: "Esta importação já está sendo materializada." };
  }

  // Tudo que for criado entra aqui, para poder ser desfeito se algo falhar no meio.
  const criados: string[] = [];
  // Onde o conteúdo vai pendurar: a pasta nova (se pedida) ou o pai escolhido.
  // Fica fora do try porque o destino é gravado no job depois da inserção.
  let rootParentId = baseParentId;

  try {
    // Posição inicial = fim da lista de irmãos no destino.
    const lastPosition = async (parentId: string | null) => {
      let q = supabase
        .from("nodes")
        .select("position")
        .eq("space_id", spaceId)
        .is("deleted_at", null)
        .order("position", { ascending: false })
        .limit(1);
      q = parentId ? q.eq("parent_id", parentId) : q.is("parent_id", null);
      const { data } = await q.maybeSingle();
      return data?.position ?? null;
    };

    // Opcional: cria a pasta que vai receber todo o conteúdo importado.
    const novaPasta = target?.newFolderTitle?.trim();
    if (novaPasta) {
      const slug = await uniqueSlug(supabase, spaceId, baseParentId, novaPasta);
      const { data: folder, error } = await supabase
        .from("nodes")
        .insert({
          space_id: spaceId,
          parent_id: baseParentId,
          type: "folder",
          title: novaPasta,
          slug,
          position: generateKeyBetween(await lastPosition(baseParentId), null),
        })
        .select("id")
        .single();
      if (error || !folder) throw new Error(error?.message ?? "falha ao criar a pasta de destino");
      criados.push(folder.id);
      rootParentId = folder.id;
    }

    let prev: string | null = await lastPosition(rootParentId);
    for (const node of tree) {
      prev = await insertProposed(supabase, spaceId, rootParentId, node, images, prev, criados);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Desfaz o que já entrou: sem isso a árvore ficava pela metade e o usuário
    // não tinha como distinguir o importado do preexistente. Ordem inversa da
    // inserção = filhos antes dos pais.
    let desfeitos = 0;
    for (const id of [...criados].reverse()) {
      const { error: delErro } = await supabase.from("nodes").delete().eq("id", id);
      if (!delErro) desfeitos++;
    }
    const limpo = desfeitos === criados.length;
    const parcial = limpo
      ? ""
      : ` Atenção: ${criados.length - desfeitos} de ${criados.length} nós não puderam ser removidos.`;
    // Rollback completo → volta para 'preview' e o usuário pode tentar de novo
    // sem duplicar nada. Rollback parcial → 'error', porque repetir duplicaria.
    await supabase
      .from("import_jobs")
      .update({ status: limpo ? "preview" : "error", error: msg })
      .eq("id", jobId);
    return { ok: false, error: `Falha ao materializar: ${msg}.${parcial}` };
  }

  // Guarda o DESTINO no job: é o que permite à tela de progresso levar o
  // usuário ao diretório novo quando a melhoria de layout terminar.
  const destino = { nodeId: rootParentId, spaceId };
  await supabase
    .from("import_jobs")
    .update({
      result_tree: {
        ...(stored ?? {}),
        destinoNodeId: rootParentId,
        destinoSpaceId: spaceId,
        ...(opcoes?.direcaoLayout ? { direcaoLayout: opcoes.direcaoLayout } : {}),
      } as Json,
    })
    .eq("id", jobId);

  // Melhoria de layout: fase em segundo plano sobre os ARTIGOS criados.
  // A árvore já está no lugar — se o worker estiver parado, nada se perde:
  // o conteúdo fica como veio da extração.
  let melhorando = false;
  if (opcoes?.melhorarLayout && criados.length) {
    const { data: artigos } = await supabase
      .from("nodes")
      .select("id")
      .in("id", criados)
      .eq("type", "article");
    const nodeIds = (artigos ?? []).map((a) => a.id);
    if (nodeIds.length) {
      try {
        await enqueueImportImprove(jobId, nodeIds);
        await supabase
          .from("import_jobs")
          .update({ status: "improving", progress: 0 })
          .eq("id", jobId);
        await supabase.rpc("import_job_log_append", {
          p_job_id: jobId,
          p_msg: `Árvore criada. Melhorando o layout de ${nodeIds.length} artigo(s) com IA…`,
        });
        melhorando = true;
      } catch {
        // Fila indisponível não pode desfazer uma importação que DEU certo:
        // segue como 'done' e o usuário melhora pelo editor se quiser.
        melhorando = false;
      }
    }
  }

  if (!melhorando) {
    await supabase.from("import_jobs").update({ status: "done" }).eq("id", jobId);
  }
  await audit({
    action: "content.import_done",
    entityType: "import_job",
    entityId: jobId,
    spaceId,
    after: {
      parentId: baseParentId,
      newFolder: target?.newFolderTitle ?? null,
      melhorarLayout: !!opcoes?.melhorarLayout,
    },
  });
  revalidatePath("/admin/conteudo");
  revalidatePath("/admin/importar");
  return { ok: true, improving: melhorando, destino };
}

/** Remove um job (e opcionalmente o arquivo). */
export async function deleteImportJob(jobId: string): Promise<ImportResult> {
  const supabase = await createClient();
  const { data: job } = await supabase
    .from("import_jobs")
    .select("space_id, source_file")
    .eq("id", jobId)
    .single();
  if (!job) return { ok: false, error: "Job não encontrado." };
  try {
    await requirePermission("content.import", job.space_id);
  } catch {
    return { ok: false, error: "Sem permissão." };
  }
  await supabase.storage.from("imports").remove([job.source_file]).catch(() => {});
  await supabase.from("import_jobs").delete().eq("id", jobId);
  revalidatePath("/admin/importar");
  return { ok: true };
}

/**
 * TENTAR DE NOVO um job que falhou.
 *
 * Um job em erro só oferecia "Remover" — e remover apaga o arquivo do Storage
 * junto. Quem tomasse um erro transitório (worker fora do ar, timeout da IA,
 * rede) tinha de subir o arquivo outra vez. Isso é caro num PDF de 200 páginas
 * e absurdo quando a causa foi o worker estar reiniciando.
 *
 * Reenfileira o MESMO registro: mesmo arquivo, mesmo destino, mesmo id. Criar um
 * job novo deixaria o antigo na lista como lixo e duplicaria o arquivo no
 * Storage — e a lista de importações é justamente onde se procura o que deu
 * errado.
 *
 * O log é PRESERVADO, com uma linha marcando a retentativa. Apagá-lo perderia a
 * pista do erro anterior, que é o que permite dizer "falhou duas vezes na
 * extração" em vez de "falhou".
 */
export async function retryImportJob(jobId: string): Promise<ImportResult> {
  const supabase = await createClient();
  const { data: job } = await supabase
    .from("import_jobs")
    .select("space_id, status, log")
    .eq("id", jobId)
    .single();
  if (!job) return { ok: false, error: "Job não encontrado." };
  try {
    await requirePermission("content.import", job.space_id);
  } catch {
    return { ok: false, error: "Sem permissão." };
  }
  if (job.status !== "error") {
    return { ok: false, error: "Só um job com erro pode ser reenviado." };
  }

  const log = parseLog(job.log);
  log.push({ at: new Date().toISOString(), msg: "— Reenviado para a fila —" });

  const { error } = await supabase
    .from("import_jobs")
    .update({ status: "queued", progress: 0, error: null, log })
    .eq("id", jobId);
  if (error) return { ok: false, error: error.message };

  // Mesma fila do envio original: o worker não distingue retentativa de job
  // novo, e não precisa — o registro é o mesmo.
  await enqueueImport(jobId);
  revalidatePath("/admin/importar");
  return { ok: true };
}

/**
 * Perguntas GENÉRICAS de layout para a importação: a IA lê uma amostra do
 * documento (títulos + primeiros parágrafos) e pergunta políticas que valerão
 * para todos os artigos. As diretivas escolhidas viajam em
 * materializeImport(opcoes.direcaoLayout) e chegam ao worker via result_tree.
 */
export async function proposeImportLayoutQuestions(
  jobId: string,
): Promise<
  { ok: true; perguntas: LayoutQuestion[] } | { ok: false; error: string }
> {
  const supabase = await createClient();
  const { data: job } = await supabase
    .from("import_jobs")
    .select("space_id, result_tree")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) return { ok: false, error: "Importação não encontrada." };
  try {
    await requirePermission("content.import", job.space_id);
  } catch {
    return { ok: false, error: "Sem permissão." };
  }
  const stored = job.result_tree as { tree?: ProposedNode[] } | null;
  const tree = stored?.tree ?? [];

  // Amostra: título de cada nó + primeiro parágrafo, até ~8k caracteres.
  const partes: string[] = [];
  let total = 0;
  const anda = (nodes: ProposedNode[]) => {
    for (const n of nodes) {
      if (total > 8000) return;
      const p = n.content.find((c) => c.type === "p") as { text: string } | undefined;
      const trecho = `${n.title}\n${p?.text ?? ""}`;
      partes.push(trecho);
      total += trecho.length;
      anda(n.children);
    }
  };
  anda(tree);
  const r = await proposeLayoutQuestions(partes.join("\n\n"), "generico");
  return r.ok ? { ok: true, perguntas: r.perguntas } : r;
}
