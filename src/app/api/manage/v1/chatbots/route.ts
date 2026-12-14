import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { lerPaginacao } from "@/lib/api/manage-read";
import { revalidatePath } from "next/cache";
import { listarChatbots, lerChatbot } from "@/lib/api/manage-queries";
import { widgetUpsertSchema, saveWidgetKeyCore } from "@/lib/widget/widget-core";
import { ehDryRun, mensagemZod, previa } from "@/lib/api/manage-write-rules";
import { auditarApi, comIdempotencia, erroDoNucleo, espacoExiste, exigirAtor, lerCorpo } from "@/lib/api/manage-write";

/** As telas do admin que mostram chatbots passam a refletir a mudança feita pela API. */
function revalidarChatbots() {
  revalidatePath("/admin/widget");
  revalidatePath("/admin/chatbot");
}

export const runtime = "nodejs";

/**
 * GET /api/manage/v1/chatbots[?space=<slug>&limit=&offset=]: chatbots (widget_keys).
 * A pk_ sai inteira (é pública). Escopo `widget.manage`. Contrato: docs/api-gestao-natcorp-sistema.md.
 */
export async function GET(req: NextRequest) {
  const auth = await authorize(req, "widget.manage");
  if ("error" in auth) return auth.error;
  const url = new URL(req.url);
  const db = createAdminClient();
  let spaceId: string | undefined;
  const slug = url.searchParams.get("space");
  if (slug) {
    const { data } = await db.from("spaces").select("id").eq("slug", slug).maybeSingle();
    if (!data) return apiError(404, "not_found", "Documentação não encontrada.");
    spaceId = data.id;
  }
  try {
    return apiJson(await listarChatbots(db, lerPaginacao(url), { spaceId }));
  } catch (e) {
    return apiError(500, "internal", (e as Error).message);
  }
}

/**
 * POST /api/manage/v1/chatbots[?dry_run=1]: cria um chatbot. Corpo = o schema do
 * admin (widgetUpsertSchema): spaceId (ou `space` = slug), name, allowedOrigins,
 * rateLimit, active, config, kind?, scopeSpaceIds?, systemPrompt?. Exige
 * X-Natcorp-Ator; aceita Idempotency-Key. Escopo `widget.manage`.
 */
export async function POST(req: NextRequest) {
  const auth = await authorize(req, "widget.manage");
  if ("error" in auth) return auth.error;
  const a = exigirAtor(req);
  if ("error" in a) return a.error;
  const corpo = await lerCorpo(req);
  if ("error" in corpo) return corpo.error;
  const body = { ...corpo.json };
  if ("id" in body) return apiError(422, "validation", "Para alterar um chatbot use PATCH /chatbots/{id}.");

  const db = createAdminClient();
  if (!body.spaceId && typeof body.space === "string") {
    const { data } = await db.from("spaces").select("id").eq("slug", body.space).maybeSingle();
    if (!data) return apiError(404, "not_found", "Documentação não encontrada.");
    body.spaceId = data.id;
  }
  delete body.space;
  const parsed = widgetUpsertSchema.safeParse(body);
  if (!parsed.success) return apiError(422, "validation", mensagemZod(parsed.error.issues));
  const { data: dona } = await db.from("spaces").select("id").eq("id", parsed.data.spaceId).maybeSingle();
  if (!dona) return apiError(404, "not_found", "Documentação não encontrada.");

  if (ehDryRun(new URL(req.url))) {
    return apiJson(
      previa("criar", "chatbot", null, parsed.data as unknown as Record<string, unknown>, [
        "gera uma chave pública nova (pk_)",
        parsed.data.active ? "nasce ativo: responde nas origens permitidas assim que a pk_ for usada" : "nasce inativo",
      ]),
    );
  }

  return comIdempotencia(db, req, auth.ctx, corpo.texto, async () => {
    const r = await saveWidgetKeyCore(db, parsed.data, { canView: espacoExiste(db), createdBy: null });
    if (!r.ok) return erroDoNucleo(r.code, r.error);
    const criado = await lerChatbot(db, r.id);
    await auditarApi(db, req, {
      ctx: auth.ctx,
      ator: a.ator,
      action: "widget.create",
      entityType: "widget_key",
      entityId: r.id,
      spaceId: r.spaceId,
      before: null,
      after: criado,
    });
    revalidarChatbots();
    return apiJson(criado, 201);
  });
}
