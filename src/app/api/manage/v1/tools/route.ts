import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { lerPaginacao, ehUuid } from "@/lib/api/manage-read";
import { revalidatePath } from "next/cache";
import { acharBaseId, listarTools, lerTool } from "@/lib/api/manage-queries";
import { toolSchema } from "@/lib/integrations/tool-rules";
import { saveToolCore } from "@/lib/integrations/tool-core";
import { ehDryRun, mensagemZod, previa, efeitosTool } from "@/lib/api/manage-write-rules";
import { auditarApi, comIdempotencia, erroDoNucleo, exigirAtor, lerCorpo } from "@/lib/api/manage-write";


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

/**
 * POST /api/manage/v1/tools[?dry_run=1]: cria uma ferramenta. Corpo = toolSchema do
 * admin. `active` é OBRIGATÓRIO e explícito (decisão do Igor, 14/12): quem chama
 * escolhe se ela já entra no funil do chat. Exige X-Natcorp-Ator; aceita
 * Idempotency-Key. Escopo `integrations.manage`.
 */
export async function POST(req: NextRequest) {
  const auth = await authorize(req, "integrations.manage");
  if ("error" in auth) return auth.error;
  const a = exigirAtor(req);
  if ("error" in a) return a.error;
  const corpo = await lerCorpo(req);
  if ("error" in corpo) return corpo.error;
  if ("id" in corpo.json) return apiError(422, "validation", "Para alterar use PATCH /tools/{id}.");
  if (typeof corpo.json.active !== "boolean") {
    return apiError(422, "validation", 'Informe "active" (true ou false): a ferramenta ativa entra no chat na hora.');
  }
  const parsed = toolSchema.safeParse(corpo.json);
  if (!parsed.success) return apiError(422, "validation", mensagemZod(parsed.error.issues));

  if (ehDryRun(new URL(req.url))) {
    return apiJson(previa("criar", "ferramenta", null, parsed.data as unknown as Record<string, unknown>, efeitosTool(parsed.data)));
  }
  const db = createAdminClient();
  return comIdempotencia(db, req, auth.ctx, corpo.texto, async () => {
    const r = await saveToolCore(db, parsed.data, null);
    if (!r.ok) return erroDoNucleo(r.code, r.error);
    const criada = await lerTool(db, r.id);
    await auditarApi(db, req, {
      ctx: auth.ctx, ator: a.ator, action: "integrations.tool.create", entityType: "ai_tool", entityId: r.id, before: null, after: criada,
    });
    revalidatePath("/admin/integracoes");
    return apiJson(criada, 201);
  });
}
