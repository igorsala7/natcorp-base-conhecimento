import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { revalidatePath } from "next/cache";
import { lerPersona } from "@/lib/api/manage-queries";
import { ehDryRun, normalizarPersona, previa } from "@/lib/api/manage-write-rules";
import { auditarApi, comIdempotencia, exigirAtor, lerCorpo } from "@/lib/api/manage-write";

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

/**
 * PATCH /api/manage/v1/spaces/{slug}/persona[?dry_run=1]: grava a persona da
 * documentação. Corpo {persona}: mesma regra do admin (trim, até 2.000 caracteres,
 * vazio = padrão do produto). Exige X-Natcorp-Ator; aceita Idempotency-Key.
 * Escopo `space.manage`.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const auth = await authorize(req, "space.manage");
  if ("error" in auth) return auth.error;
  const a = exigirAtor(req);
  if ("error" in a) return a.error;
  const corpo = await lerCorpo(req);
  if ("error" in corpo) return corpo.error;
  if (!("persona" in corpo.json)) return apiError(422, "validation", 'Informe "persona" (texto; vazio volta ao padrão).');
  if (corpo.json.persona !== null && typeof corpo.json.persona !== "string") {
    return apiError(422, "validation", '"persona" deve ser texto ou null.');
  }

  const { slug } = await params;
  const db = createAdminClient();
  const atual = await lerPersona(db, slug);
  if (!atual) return apiError(404, "not_found", "Documentação não encontrada.");
  const nova = normalizarPersona(corpo.json.persona);
  const antes = { persona: atual.persona || null };
  const depois = { persona: nova };
  const efeitos = [
    nova ? "o assistente desta documentação passa a seguir esta persona" : "o assistente volta à persona padrão do produto",
    "as regras absolutas do produto continuam anexadas depois da persona",
  ];
  if (ehDryRun(new URL(req.url))) return apiJson(previa("alterar", "persona", antes, depois, efeitos));

  return comIdempotencia(db, req, auth.ctx, corpo.texto, async () => {
    const { error } = await db.from("spaces").update({ chat_prompt: nova }).eq("id", atual.space_id);
    if (error) return apiError(500, "db_error", `Falha ao salvar: ${error.message}`);
    await auditarApi(db, req, {
      ctx: auth.ctx, ator: a.ator, action: "space.update", entityType: "space", entityId: atual.space_id, spaceId: atual.space_id,
      before: { chat_prompt: antes.persona }, after: { chat_prompt: nova },
    });
    revalidatePath("/admin/assistente");
    return apiJson({ ...atual, persona: nova ?? "" });
  });
}
