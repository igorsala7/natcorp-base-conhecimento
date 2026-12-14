import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { ehUuid } from "@/lib/api/manage-read";
import { revalidatePath } from "next/cache";
import { lerAgente, agenteComoEntrada, dependenciasAgente } from "@/lib/api/manage-queries";
import { agentSchema, saveAgentCore, deleteAgentCore } from "@/lib/integrations/agent-core";
import { ehDryRun, mensagemZod, previa, efeitosAgente } from "@/lib/api/manage-write-rules";
import { auditarApi, comIdempotencia, erroDoNucleo, exigirAtor, lerCorpo } from "@/lib/api/manage-write";

export const runtime = "nodejs";

/** GET /api/manage/v1/agents/{id}: um agente. Escopo `integrations.manage`. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(req, "integrations.manage");
  if ("error" in auth) return auth.error;
  const { id } = await params;
  if (!ehUuid(id)) return apiError(400, "validation", "Id inválido.");
  try {
    const a = await lerAgente(createAdminClient(), id);
    return a ? apiJson(a) : apiError(404, "not_found", "Agente não encontrado.");
  } catch (e) {
    return apiError(500, "internal", (e as Error).message);
  }
}

/**
 * PATCH /api/manage/v1/agents/{id}[?dry_run=1]: altera um agente. Parcial: campos
 * ausentes ficam como estão; sem `toolIds` no corpo, as ferramentas atuais são
 * MANTIDAS (o núcleo regrava a lista inteira, então ela é carregada antes).
 * requires_perfil e publico não passam por aqui e são preservados.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(req, "integrations.manage");
  if ("error" in auth) return auth.error;
  const a = exigirAtor(req);
  if ("error" in a) return a.error;
  const { id } = await params;
  if (!ehUuid(id)) return apiError(400, "validation", "Id inválido.");
  const corpo = await lerCorpo(req);
  if ("error" in corpo) return corpo.error;
  if ("id" in corpo.json && corpo.json.id !== id) return apiError(422, "validation", 'O campo "id" não pode ser alterado.');

  const db = createAdminClient();
  const atual = await agenteComoEntrada(db, id);
  if (!atual) return apiError(404, "not_found", "Agente não encontrado.");
  const parsed = agentSchema.safeParse({ ...atual, ...corpo.json, id });
  if (!parsed.success) return apiError(422, "validation", mensagemZod(parsed.error.issues));

  if (ehDryRun(new URL(req.url))) {
    return apiJson(previa("alterar", "agente", atual, parsed.data as unknown as Record<string, unknown>, efeitosAgente(parsed.data)));
  }
  return comIdempotencia(db, req, auth.ctx, corpo.texto, async () => {
    const antes = await lerAgente(db, id);
    const r = await saveAgentCore(db, parsed.data, null);
    if (!r.ok) return erroDoNucleo(r.code, r.error);
    const depois = await lerAgente(db, id);
    await auditarApi(db, req, {
      ctx: auth.ctx, ator: a.ator, action: "integrations.agent.update", entityType: "ai_agent", entityId: id, before: antes, after: depois,
    });
    revalidatePath("/admin/integracoes");
    return apiJson(depois);
  });
}

/**
 * DELETE /api/manage/v1/agents/{id}?confirm={id}: apaga de verdade (vínculos com
 * ferramentas caem; filhos ficam sem pai). Sem confirm: 409 com as dependências.
 * A auditoria guarda o agente COMPLETO, com tool_ids, ANTES de apagar: foi a falta
 * disso que impediu recuperar o nati_operador (14/12). Se falhar, nada é apagado.
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(req, "integrations.manage");
  if ("error" in auth) return auth.error;
  const a = exigirAtor(req);
  if ("error" in a) return a.error;
  const { id } = await params;
  if (!ehUuid(id)) return apiError(400, "validation", "Id inválido.");

  const db = createAdminClient();
  const antes = await lerAgente(db, id);
  if (!antes) return apiError(404, "not_found", "Agente não encontrado.");
  const dependencias = await dependenciasAgente(db, id);
  const efeitos = [
    "as ferramentas que só ele vinculava somem do chat para os perfis dele",
    `${dependencias.vinculos_com_ferramentas} vínculo(s) com ferramentas apagados junto`,
  ];
  if (dependencias.agentes_filhos_ficam_sem_pai.length) efeitos.push(`agentes sem pai depois: ${dependencias.agentes_filhos_ficam_sem_pai.join(", ")}`);
  const url = new URL(req.url);
  if (ehDryRun(url)) return apiJson({ ...previa("excluir", "agente", antes as Record<string, unknown>, null, efeitos), dependencias });
  if (url.searchParams.get("confirm") !== id) {
    return apiJson(
      { error: "Confirme a exclusão repetindo o id em ?confirm=.", code: "dependencies", recurso: { id, key: (antes as Record<string, unknown>).key }, dependencias, efeitos },
      409,
    );
  }
  const auditado = await auditarApi(db, req, {
    ctx: auth.ctx, ator: a.ator, action: "integrations.agent.delete", entityType: "ai_agent", entityId: id, before: antes, after: { excluido: true },
  });
  if (!auditado) return apiError(500, "audit_failed", "A auditoria falhou; por segurança o agente NÃO foi apagado.");
  const r = await deleteAgentCore(db, id);
  if (!r.ok) return erroDoNucleo(r.code, r.error);
  revalidatePath("/admin/integracoes");
  return apiJson({ ok: true, excluido: id });
}
