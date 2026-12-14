import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { ehUuid } from "@/lib/api/manage-read";
import { revalidatePath } from "next/cache";
import { lerTool, toolComoEntrada, dependenciasTool } from "@/lib/api/manage-queries";
import { toolSchema } from "@/lib/integrations/tool-rules";
import { saveToolCore, deleteToolCore } from "@/lib/integrations/tool-core";
import { ehDryRun, mensagemZod, previa, efeitosTool } from "@/lib/api/manage-write-rules";
import { auditarApi, comIdempotencia, erroDoNucleo, exigirAtor, lerCorpo } from "@/lib/api/manage-write";

export const runtime = "nodejs";

/** GET /api/manage/v1/tools/{id}: uma ferramenta completa (inclui prompt e desempates). Escopo `integrations.manage`. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(req, "integrations.manage");
  if ("error" in auth) return auth.error;
  const { id } = await params;
  if (!ehUuid(id)) return apiError(400, "validation", "Id inválido.");
  try {
    const t = await lerTool(createAdminClient(), id);
    return t ? apiJson(t) : apiError(404, "not_found", "Ferramenta não encontrada.");
  } catch (e) {
    return apiError(500, "internal", (e as Error).message);
  }
}

/**
 * PATCH /api/manage/v1/tools/{id}[?dry_run=1]: altera uma ferramenta. Parcial: campos
 * ausentes ficam como estão; `bases`, `modulos` e `vence_de` só são reescritos se
 * vierem no corpo. A chave (`key`) pode mudar; o id não. Exige X-Natcorp-Ator.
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
  const atual = await toolComoEntrada(db, id);
  if (!atual) return apiError(404, "not_found", "Ferramenta não encontrada.");
  // Vínculos só entram no save se vieram no corpo (undefined = o núcleo não mexe).
  const { bases: _b, modulos: _m, vence_de: _v, ...base } = atual;
  void _b; void _m; void _v;
  const parsed = toolSchema.safeParse({ ...base, ...corpo.json, id });
  if (!parsed.success) return apiError(422, "validation", mensagemZod(parsed.error.issues));

  if (ehDryRun(new URL(req.url))) {
    const depois = { ...atual, ...parsed.data } as Record<string, unknown>;
    return apiJson(previa("alterar", "ferramenta", atual, depois, efeitosTool(parsed.data)));
  }
  return comIdempotencia(db, req, auth.ctx, corpo.texto, async () => {
    const antes = await lerTool(db, id);
    const r = await saveToolCore(db, parsed.data, null);
    if (!r.ok) return erroDoNucleo(r.code, r.error);
    const depois = await lerTool(db, id);
    await auditarApi(db, req, {
      ctx: auth.ctx, ator: a.ator, action: "integrations.tool.update", entityType: "ai_tool", entityId: id, before: antes, after: depois,
    });
    revalidatePath("/admin/integracoes");
    return apiJson(depois);
  });
}

/**
 * DELETE /api/manage/v1/tools/{id}?confirm={id}: apaga de verdade (acessos, vínculos
 * com agentes, módulos, desempates e embeddings caem em cascata). Sem confirm: 409
 * com as dependências. A auditoria guarda a ferramenta COMPLETA e os agent_ids antes;
 * se falhar, nada é apagado.
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(req, "integrations.manage");
  if ("error" in auth) return auth.error;
  const a = exigirAtor(req);
  if ("error" in a) return a.error;
  const { id } = await params;
  if (!ehUuid(id)) return apiError(400, "validation", "Id inválido.");

  const db = createAdminClient();
  const antes = await lerTool(db, id);
  if (!antes) return apiError(404, "not_found", "Ferramenta não encontrada.");
  const dependencias = await dependenciasTool(db, id);
  const efeitos = [
    "some do chat em todas as bases na hora",
    `${dependencias.acessos_por_base} acesso(s) por base, ${dependencias.vinculos_com_agentes} vínculo(s) com agentes, ${dependencias.modulos} módulo(s) e ${dependencias.regras_de_desempate} regra(s) de desempate apagados junto`,
  ];
  const url = new URL(req.url);
  if (ehDryRun(url)) return apiJson({ ...previa("excluir", "ferramenta", antes as Record<string, unknown>, null, efeitos), dependencias });
  if (url.searchParams.get("confirm") !== id) {
    return apiJson(
      { error: "Confirme a exclusão repetindo o id em ?confirm=.", code: "dependencies", recurso: { id, key: (antes as Record<string, unknown>).key }, dependencias, efeitos },
      409,
    );
  }
  const auditado = await auditarApi(db, req, {
    ctx: auth.ctx, ator: a.ator, action: "integrations.tool.delete", entityType: "ai_tool", entityId: id,
    before: { ...antes, agent_ids: dependencias.agent_ids }, after: { excluido: true },
  });
  if (!auditado) return apiError(500, "audit_failed", "A auditoria falhou; por segurança a ferramenta NÃO foi apagada.");
  const r = await deleteToolCore(db, id);
  if (!r.ok) return erroDoNucleo(r.code, r.error);
  revalidatePath("/admin/integracoes");
  return apiJson({ ok: true, excluido: id });
}
