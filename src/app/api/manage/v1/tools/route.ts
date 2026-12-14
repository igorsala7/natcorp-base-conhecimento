import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { lerPaginacao, ehUuid } from "@/lib/api/manage-read";
import { acharBaseId, listarTools } from "@/lib/api/manage-queries";

export const runtime = "nodejs";

/**
 * GET /api/manage/v1/tools[?base=<id|base_code>&limit=&offset=]: ferramentas, com o
 * acesso por base e os módulos. Escopo `integrations.manage`.
 */
export async function GET(req: NextRequest) {
  const auth = await authorize(req, "integrations.manage");
  if ("error" in auth) return auth.error;
  const url = new URL(req.url);
  const db = createAdminClient();
  try {
    let baseId: string | undefined;
    const base = url.searchParams.get("base");
    if (base) {
      const achada = await acharBaseId(db, base, ehUuid(base));
      if (!achada) return apiError(404, "not_found", "Base não encontrada.");
      baseId = achada;
    }
    return apiJson(await listarTools(db, lerPaginacao(url), { baseId }));
  } catch (e) {
    return apiError(500, "internal", (e as Error).message);
  }
}
