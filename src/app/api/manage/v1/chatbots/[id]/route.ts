import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { ehUuid } from "@/lib/api/manage-read";
import { revalidatePath } from "next/cache";
import { lerChatbot, chatbotComoEntrada, dependenciasChatbot } from "@/lib/api/manage-queries";
import { widgetUpsertSchema, saveWidgetKeyCore, deleteWidgetKeyCore } from "@/lib/widget/widget-core";
import { ehDryRun, mensagemZod, previa } from "@/lib/api/manage-write-rules";
import { auditarApi, comIdempotencia, erroDoNucleo, espacoExiste, exigirAtor, lerCorpo } from "@/lib/api/manage-write";

function revalidarChatbots() {
  revalidatePath("/admin/widget");
  revalidatePath("/admin/chatbot");
}

/** Campos que o PATCH aceita. Dona (spaceId), tipo (kind) e id não mudam por aqui. */
const EDITAVEIS = ["name", "allowedOrigins", "rateLimit", "active", "config", "scopeSpaceIds", "systemPrompt"] as const;

export const runtime = "nodejs";

/** GET /api/manage/v1/chatbots/{id}: um chatbot com escopo de documentações. Escopo `widget.manage`. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(req, "widget.manage");
  if ("error" in auth) return auth.error;
  const { id } = await params;
  if (!ehUuid(id)) return apiError(400, "validation", "Id inválido.");
  try {
    const c = await lerChatbot(createAdminClient(), id);
    return c ? apiJson(c) : apiError(404, "not_found", "Chatbot não encontrado.");
  } catch (e) {
    return apiError(500, "internal", (e as Error).message);
  }
}

/**
 * PATCH /api/manage/v1/chatbots/{id}[?dry_run=1]: altera um chatbot. Parcial: só os
 * campos enviados (`config` é mesclado chave a chave). A documentação dona e o
 * tipo não mudam por aqui. Exige X-Natcorp-Ator; aceita Idempotency-Key.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(req, "widget.manage");
  if ("error" in auth) return auth.error;
  const a = exigirAtor(req);
  if ("error" in a) return a.error;
  const { id } = await params;
  if (!ehUuid(id)) return apiError(400, "validation", "Id inválido.");
  const corpo = await lerCorpo(req);
  if ("error" in corpo) return corpo.error;

  const db = createAdminClient();
  const atual = await chatbotComoEntrada(db, id);
  if (!atual) return apiError(404, "not_found", "Chatbot não encontrado.");
  const b = corpo.json;
  for (const k of ["spaceId", "space", "kind", "id"] as const) {
    if (k in b && b[k] !== (atual as Record<string, unknown>)[k === "space" ? "spaceId" : k]) {
      return apiError(422, "validation", `O campo "${k}" não pode ser alterado por aqui.`);
    }
  }
  const desconhecidos = Object.keys(b).filter((k) => !(EDITAVEIS as readonly string[]).includes(k) && !["spaceId", "kind", "id"].includes(k));
  if (desconhecidos.length) return apiError(422, "validation", `Campos não aceitos: ${desconhecidos.join(", ")}.`);

  const mesclado: Record<string, unknown> = { ...atual };
  for (const k of EDITAVEIS) if (k in b) mesclado[k] = b[k];
  if (b.config && typeof b.config === "object" && !Array.isArray(b.config)) mesclado.config = { ...atual.config, ...(b.config as object) };
  const parsed = widgetUpsertSchema.safeParse(mesclado);
  if (!parsed.success) return apiError(422, "validation", mensagemZod(parsed.error.issues));

  if (ehDryRun(new URL(req.url))) {
    const efeitos = parsed.data.active !== atual.active ? [parsed.data.active ? "volta a responder" : "para de responder no site do cliente"] : [];
    return apiJson(previa("alterar", "chatbot", atual as Record<string, unknown>, parsed.data as unknown as Record<string, unknown>, efeitos));
  }

  return comIdempotencia(db, req, auth.ctx, corpo.texto, async () => {
    const antes = await lerChatbot(db, id);
    const r = await saveWidgetKeyCore(db, parsed.data, { canView: espacoExiste(db), createdBy: null });
    if (!r.ok) return erroDoNucleo(r.code, r.error);
    const depois = await lerChatbot(db, id);
    await auditarApi(db, req, {
      ctx: auth.ctx, ator: a.ator, action: "widget.update", entityType: "widget_key", entityId: id, spaceId: r.spaceId, before: antes, after: depois,
    });
    revalidarChatbots();
    return apiJson(depois);
  });
}

/**
 * DELETE /api/manage/v1/chatbots/{id}?confirm={id}: apaga de verdade. Sem `confirm`
 * igual ao id, responde 409 `dependencies` com o que seria afetado (o portal só
 * envia o confirm depois que a pessoa DIGITA "SIM"). O estado completo vai para a
 * auditoria ANTES de apagar; se a auditoria falhar, nada é apagado.
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(req, "widget.manage");
  if ("error" in auth) return auth.error;
  const a = exigirAtor(req);
  if ("error" in a) return a.error;
  const { id } = await params;
  if (!ehUuid(id)) return apiError(400, "validation", "Id inválido.");

  const db = createAdminClient();
  const antes = await lerChatbot(db, id);
  if (!antes) return apiError(404, "not_found", "Chatbot não encontrado.");
  const url = new URL(req.url);
  const dependencias = await dependenciasChatbot(db, id);
  const efeitos = [
    "a pk_ para de funcionar na hora: o chat some do site do cliente",
    `${dependencias.escopo_apagado} vínculo(s) de documentação apagados`,
    "conjuntos de dados, relatórios salvos e análises ficam, mas sem vínculo com o chatbot",
  ];
  if (ehDryRun(url)) return apiJson({ ...previa("excluir", "chatbot", antes as Record<string, unknown>, null, efeitos), dependencias });
  if (url.searchParams.get("confirm") !== id) {
    return apiJson(
      { error: "Confirme a exclusão repetindo o id em ?confirm=.", code: "dependencies", recurso: { id, nome: antes.name }, dependencias, efeitos },
      409,
    );
  }

  const auditado = await auditarApi(db, req, {
    ctx: auth.ctx, ator: a.ator, action: "widget.delete", entityType: "widget_key", entityId: id, spaceId: antes.space_id, before: antes, after: { excluido: true },
  });
  if (!auditado) return apiError(500, "audit_failed", "A auditoria falhou; por segurança o chatbot NÃO foi apagado.");
  const r = await deleteWidgetKeyCore(db, id, antes.space_id);
  if (!r.ok) return erroDoNucleo(r.code, r.error);
  revalidarChatbots();
  return apiJson({ ok: true, excluido: id });
}
