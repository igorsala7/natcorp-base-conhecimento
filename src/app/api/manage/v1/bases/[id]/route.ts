import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { ehUuid } from "@/lib/api/manage-read";
import { acharBaseId, lerBase } from "@/lib/api/manage-queries";

export const runtime = "nodejs";

/** GET /api/manage/v1/bases/{id|base_code}: uma base. Escopo `integrations.manage`. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize(req, "integrations.manage");
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const db = createAdminClient();
  try {
    const baseId = await acharBaseId(db, id, ehUuid(id));
    const b = baseId ? await lerBase(db, baseId) : null;
    return b ? apiJson(b) : apiError(404, "not_found", "Base não encontrada.");
  } catch (e) {
    return apiError(500, "internal", (e as Error).message);
  }
}
