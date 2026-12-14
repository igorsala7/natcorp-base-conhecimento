import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { lerPersona } from "@/lib/api/manage-queries";

export const runtime = "nodejs";

/** GET /api/manage/v1/spaces/{slug}/persona: persona (chat_prompt) da documentação. Escopo `space.manage`. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const auth = await authorize(req, "space.manage");
  if ("error" in auth) return auth.error;
  const { slug } = await params;
  try {
    const p = await lerPersona(createAdminClient(), slug);
    return p ? apiJson(p) : apiError(404, "not_found", "Documentação não encontrada.");
  } catch (e) {
    return apiError(500, "internal", (e as Error).message);
  }
}
