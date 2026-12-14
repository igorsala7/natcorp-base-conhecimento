import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { lerPaginacao } from "@/lib/api/manage-read";
import { listarChatbots } from "@/lib/api/manage-queries";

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
