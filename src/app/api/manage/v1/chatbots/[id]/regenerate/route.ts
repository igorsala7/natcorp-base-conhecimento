import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { ehUuid } from "@/lib/api/manage-read";
import { lerChatbot } from "@/lib/api/manage-queries";
import { regenerateWidgetKeyCore, widgetKeyOwner } from "@/lib/widget/widget-core";
import { ehDryRun, previa } from "@/lib/api/manage-write-rules";
import { auditarApi, comIdempotencia, erroDoNucleo, exigirAtor } from "@/lib/api/manage-write";

export const runtime = "nodejs";

/**
 * POST /api/manage/v1/chatbots/{id}/regenerate[?dry_run=1]: gera uma pk_ nova; a
 * antiga para de funcionar na hora. O dono vem do banco (widgetKeyOwner), nunca
 * do pedido. Exige X-Natcorp-Ator; aceita Idempotency-Key. Escopo `widget.manage`.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(req, "widget.manage");
  if ("error" in auth) return auth.error;
  const a = exigirAtor(req);
  if ("error" in a) return a.error;
  const { id } = await params;
  if (!ehUuid(id)) return apiError(400, "validation", "Id inválido.");

  const db = createAdminClient();
  const dono = await widgetKeyOwner(db, id);
  if (!dono) return apiError(404, "not_found", "Chatbot não encontrado.");
  const antes = await lerChatbot(db, id);
  const efeitos = ["a chave atual para de funcionar imediatamente: o site do cliente fica sem chat até receber a nova pk_"];
  if (ehDryRun(new URL(req.url))) {
    return apiJson(previa("regenerar", "chatbot", { public_key: antes?.public_key }, { public_key: "(nova, gerada ao aplicar)" }, efeitos));
  }

  return comIdempotencia(db, req, auth.ctx, "", async () => {
    const r = await regenerateWidgetKeyCore(db, id, dono);
    if (!r.ok) return erroDoNucleo(r.code, r.error);
    const depois = await lerChatbot(db, id);
    await auditarApi(db, req, {
      ctx: auth.ctx, ator: a.ator, action: "widget.regenerate", entityType: "widget_key", entityId: id, spaceId: dono,
      before: { public_key: antes?.public_key }, after: { public_key: depois?.public_key },
    });
    revalidatePath("/admin/widget");
    revalidatePath("/admin/chatbot");
    return apiJson(depois);
  });
}
