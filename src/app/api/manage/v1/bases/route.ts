import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { lerPaginacao } from "@/lib/api/manage-read";
import { listarBases } from "@/lib/api/manage-queries";

export const runtime = "nodejs";

/**
 * GET /api/manage/v1/bases[?limit=&offset=]: bases de integração (um cliente cada),
 * com credencial resumida (sem valor de segredo), documentações e chave de rastreio.
 * Escopo `integrations.manage`.
 */
export async function GET(req: NextRequest) {
  const auth = await authorize(req, "integrations.manage");
  if ("error" in auth) return auth.error;
  try {
    return apiJson(await listarBases(createAdminClient(), lerPaginacao(new URL(req.url))));
  } catch (e) {
    return apiError(500, "internal", (e as Error).message);
  }
}
