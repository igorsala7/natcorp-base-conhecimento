import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { lerPaginacao } from "@/lib/api/manage-read";
import { listarAgentes } from "@/lib/api/manage-queries";

export const runtime = "nodejs";

/** GET /api/manage/v1/agents[?limit=&offset=]: agentes com os ids das ferramentas. Escopo `integrations.manage`. */
export async function GET(req: NextRequest) {
  const auth = await authorize(req, "integrations.manage");
  if ("error" in auth) return auth.error;
  try {
    return apiJson(await listarAgentes(createAdminClient(), lerPaginacao(new URL(req.url))));
  } catch (e) {
    return apiError(500, "internal", (e as Error).message);
  }
}
