import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { ehUuid } from "@/lib/api/manage-read";
import { lerChatbot } from "@/lib/api/manage-queries";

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
