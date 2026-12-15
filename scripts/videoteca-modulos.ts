/**
 * Vídeos da Videoteca no topo de cada módulo da documentação.
 *
 * Fonte: a Videoteca (natcorp-videoteca.netlify.app), que guarda, por módulo,
 * o vídeo de APRESENTAÇÃO e o de TREINAMENTO (lido ao vivo da RPC pública
 * `ptl_videoteca_listar`, a mesma que a página usa).
 *
 * No portal, a página de um módulo é a PASTA de 1º nível, com todos os artigos
 * dela em leitura corrida. Por isso o vídeo entra como um ARTIGO próprio,
 * "Apresentação do módulo", criado como PRIMEIRO item da pasta:
 *   · bloco de vídeo (Vimeo) com a apresentação, em destaque;
 *   · logo abaixo, botão "Assista o Treinamento" para o vídeo de treinamento.
 * Os espaços de cliente herdam a pasta global, então recebem o mesmo artigo.
 *
 * Idempotente: se o artigo já existe na pasta, só atualiza os links e republica.
 * Publica pelo núcleo canônico (snapshot em article_versions + reindex) e grava
 * uma linha em audit_log por artigo.
 *
 *   npm run videoteca:modulos              # simula: mostra o que faria
 *   npm run videoteca:modulos -- --gravar  # grava e publica
 */
import { WebSocket } from "undici";
(globalThis as { WebSocket?: unknown }).WebSocket ??= WebSocket;

import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { generateKeyBetween } from "fractional-indexing";
import type { Database, Json } from "../src/lib/database.types";
import type { BlockDoc } from "../src/lib/blocks/schema";
import { uniqueSlug } from "../src/lib/content/unique-slug";
import { extractText, publishNodeCore } from "../src/lib/content/publish-core";

const GRAVAR = process.argv.includes("--gravar");
const ESPACO = "natcorp";
const TITULO = "Apresentação do módulo";
const ROTULO_BOTAO = "Assista o Treinamento";

const VIDEOTECA = {
  url: "https://ojaynaqktyemcnxybvey.supabase.co/rest/v1/rpc/ptl_videoteca_listar",
  // chave PUBLICÁVEL (a mesma embutida na página pública da Videoteca)
  key: "sb_publishable_qhmpGDHU140-0eWpdqorqQ__OihGzzZ",
};

/** Chave do módulo na Videoteca → título da pasta de 1º nível no espaço natcorp. */
const PASTAS: Record<string, string | null> = {
  "chamado-interno": "Chamado Interno",
  onboarding: "OnBoarding",
  "portal-chamados": null, // sem vídeos publicados na Videoteca
  treinamento: "Treinamento",
  recrutamento: "Recrutamento e Seleção",
  "portal-candidato": "Portal do Candidato - Cadastro de Currículo",
  "portal-colaborador": "Painel do Colaborador",
  "portal-gestor": "Painel do Gestor",
  requisicoes: "Requisições",
  "blog-corporativo": "Blog Corporativo",
  natdocs: "Assinatura Eletrônica",
  juridico: "Jurídico",
  cargos: "Cargos",
  "adm-pessoal": "Administração de Pessoal",
  "adm-basica": "Administração Básica",
  "adm-acessos": "Acessos",
  folha: "Folha de Pagamento",
  esocial: "eSocial",
  "integracao-dados": "Carga de Dados", // "Importação e Exportação de Dados (texto / APIs)"
  "portal-operador": "Painel do Operador",
  frequencia: "Frequência - Ponto Eletrônico",
  beneficios: "Benefícios",
  movimentacoes: "Movimentações",
  avaliacao: "Avaliações",
  "contrato-gestao": "Contrato de Gestão",
  "botao-acoes": "Botão Ações - Criar Gráficos e Relatórios",
  bi: "Business Intelligence (BI)",
  medicina: "Medicina Ocupacional",
  seguranca: "Segurança do Trabalho",
};

/** Link limpo do Vimeo (sem ?share=… etc.), preservando o código de não listado. */
function limpar(url: string): string {
  const m = url.match(/vimeo\.com\/(\d+)(?:\/([0-9a-f]{6,}))?/i);
  return m ? `https://vimeo.com/${m[1]}${m[2] ? `/${m[2]}` : ""}` : url.trim();
}

/**
 * Módulos que NÃO ganham o botão de treinamento, mesmo que a Videoteca liste um.
 * A fonte da verdade é o CSV "Vídeos PRD_ no Vimeo": ali "Carga de Dados" não
 * tem vídeo de treinamento (decisão do Igor, 15/12/2026).
 */
const SEM_TREINAMENTO = new Set(["integracao-dados"]);

function documento(apresentacao: string, treinamento: string | null): BlockDoc {
  return {
    version: 2,
    blocks: [
      { id: randomUUID(), type: "video", data: { provider: "vimeo", url: apresentacao } },
      ...(treinamento
        ? [{ id: randomUUID(), type: "button", data: { label: ROTULO_BOTAO, href: treinamento, variant: "primary" } }]
        : []),
    ],
  } as BlockDoc;
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY ausentes.");
  const db = createClient<Database>(url, key, { auth: { persistSession: false } });

  const r = await fetch(VIDEOTECA.url, {
    method: "POST",
    headers: { apikey: VIDEOTECA.key, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!r.ok) throw new Error(`Videoteca respondeu ${r.status}`);
  const lista = (await r.json()) as { modulo: string; video_id: string; url: string }[];
  const videos = new Map<string, { apr?: string; tre?: string }>();
  for (const v of lista) {
    if (!v.url) continue;
    const e = videos.get(v.modulo) ?? {};
    if (v.video_id === "treinamento") e.tre = limpar(v.url);
    else e.apr = limpar(v.url); // "conceitual" ou "apresentacao"
    videos.set(v.modulo, e);
  }

  const { data: espaco } = await db.from("spaces").select("id").eq("slug", ESPACO).single();
  if (!espaco) throw new Error(`Espaço ${ESPACO} não encontrado.`);
  const { data: raizes } = await db
    .from("nodes")
    .select("id, title")
    .eq("space_id", espaco.id)
    .is("parent_id", null)
    .is("deleted_at", null);

  let feitos = 0;
  for (const [modulo, pasta] of Object.entries(PASTAS)) {
    const v = videos.get(modulo);
    if (!pasta) {
      console.log(`· ${modulo}: sem pasta mapeada, pulado`);
      continue;
    }
    const semTreino = SEM_TREINAMENTO.has(modulo);
    if (!v?.apr || (!v?.tre && !semTreino)) {
      console.log(`· ${modulo}: Videoteca sem os dois vídeos, pulado`);
      continue;
    }
    const alvo = (raizes ?? []).filter((n) => n.title === pasta);
    if (alvo.length !== 1) {
      console.log(`! ${modulo}: pasta "${pasta}" encontrada ${alvo.length}x, pulado`);
      continue;
    }
    const pastaId = alvo[0]!.id;
    const { data: filhos } = await db
      .from("nodes")
      .select("id, title, position")
      .eq("parent_id", pastaId)
      .is("deleted_at", null)
      .order("position", { ascending: true });
    const existente = (filhos ?? []).find((f) => f.title === TITULO);
    const tre = semTreino ? null : v.tre!;
    const doc = documento(v.apr, tre);
    const texto = extractText(doc);

    if (!GRAVAR) {
      console.log(`${existente ? "~ atualizar" : "+ criar"}  ${pasta}\n     apresentação ${v.apr}\n     treinamento  ${tre ?? "(sem botão)"}`);
      feitos++;
      continue;
    }

    let nodeId: string;
    if (existente) {
      nodeId = existente.id;
      const { error } = await db
        .from("articles")
        .update({ content_json: doc as unknown as Json, content_text: texto, excerpt: texto.slice(0, 200) })
        .eq("node_id", nodeId);
      if (error) throw new Error(`${pasta}: ${error.message}`);
    } else {
      const primeiro = filhos?.[0]?.position ?? null;
      const position = generateKeyBetween(null, primeiro);
      const slug = await uniqueSlug(db, espaco.id, pastaId, TITULO);
      const { data: node, error } = await db
        .from("nodes")
        .insert({ space_id: espaco.id, parent_id: pastaId, type: "article", title: TITULO, slug, position })
        .select("id")
        .single();
      if (error || !node) throw new Error(`${pasta}: ${error?.message}`);
      nodeId = node.id;
      const { error: e2 } = await db.from("articles").insert({
        node_id: nodeId,
        content_json: doc as unknown as Json,
        content_text: texto,
        excerpt: texto.slice(0, 200),
      });
      if (e2) throw new Error(`${pasta}: ${e2.message}`);
    }

    const pub = await publishNodeCore(db, nodeId, espaco.id, "Vídeos da Videoteca");
    if (!pub.ok) throw new Error(`${pasta}: ${pub.error}`);
    await db.from("audit_log").insert({
      actor_id: null,
      action: existente ? "article.update" : "article.create",
      entity_type: "node",
      entity_id: nodeId,
      space_id: espaco.id,
      before: null,
      after: { titulo: TITULO, pasta, modulo, apresentacao: v.apr, treinamento: tre, _script: "videoteca-modulos" } as Json,
    });
    console.log(`${existente ? "~ atualizado" : "+ criado"}  ${pasta}`);
    feitos++;
  }
  console.log(`\n${feitos} módulo(s) ${GRAVAR ? "gravados e publicados" : "a gravar (simulação; use --gravar)"}.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
