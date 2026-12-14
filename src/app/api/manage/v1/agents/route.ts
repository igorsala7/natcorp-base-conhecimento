import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorize, apiJson, apiError } from "@/lib/api/manage";
import { lerPaginacao } from "@/lib/api/manage-read";
import { revalidatePath } from "next/cache";
import { listarAgentes, lerAgente } from "@/lib/api/manage-queries";
import { agentSchema, saveAgentCore } from "@/lib/integrations/agent-core";
import { ehDryRun, mensagemZod, previa, efeitosAgente } from "@/lib/api/manage-write-rules";
import { auditarApi, comIdempotencia, erroDoNucleo, exigirAtor, lerCorpo } from "@/lib/api/manage-write";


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

/**
 * POST /api/manage/v1/agents[?dry_run=1]: cria um agente. Corpo = agentSchema do
 * admin (key, name, description, toolIds, priority, active...). Exige
 * X-Natcorp-Ator; aceita Idempotency-Key. Escopo `integrations.manage`.
 */
export async function POST(req: NextRequest) {
  const auth = await authorize(req, "integrations.manage");
  if ("error" in auth) return auth.error;
  const a = exigirAtor(req);
  if ("error" in a) return a.error;
  const corpo = await lerCorpo(req);
  if ("error" in corpo) return corpo.error;
  if ("id" in corpo.json) return apiError(422, "validation", "Para alterar use PATCH /agents/{id}.");
  const parsed = agentSchema.safeParse(corpo.json);
  if (!parsed.success) return apiError(422, "validation", mensagemZod(parsed.error.issues));

  if (ehDryRun(new URL(req.url))) {
    return apiJson(previa("criar", "agente", null, parsed.data as unknown as Record<string, unknown>, efeitosAgente(parsed.data)));
  }
  const db = createAdminClient();
  return comIdempotencia(db, req, auth.ctx, corpo.texto, async () => {
    const r = await saveAgentCore(db, parsed.data, null);
    if (!r.ok) return erroDoNucleo(r.code, r.error);
    const criado = await lerAgente(db, r.id);
    await auditarApi(db, req, {
      ctx: auth.ctx, ator: a.ator, action: "integrations.agent.create", entityType: "ai_agent", entityId: r.id, before: null, after: criado,
    });
    revalidatePath("/admin/integracoes");
    return apiJson(criado, 201);
  });
}
