import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { ehUuid } from "@/lib/api/manage-read";
import { lerTool } from "@/lib/api/manage-queries";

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
