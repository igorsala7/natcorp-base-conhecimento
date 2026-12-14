import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { invalidateBaseContext } from "@/lib/integrations/resolve";

/**
 * Núcleo dos agentes (`ai_agents` + `ai_agent_tools`), SEM sessão, auditoria nem
 * revalidate. Quem chama já checou `integrations.manage`.
 * Ver docs/api-gestao-natcorp-sistema.md.
 */
export type AgentDb = SupabaseClient<Database>;
export type AgentErrorCode = "validation" | "duplicate" | "db_error";
export type AgentCoreResult = { ok: true; id: string } | { ok: false; error: string; code: AgentErrorCode };

export const agentSchema = z.object({
  id: z.string().uuid().optional(),
  key: z
    .string()
    .trim()
    .min(1, "Informe uma chave.")
    .max(80)
    .regex(/^[a-z0-9_]+$/, "Chave: só minúsculas, números e _."),
  name: z.string().trim().min(1, "Informe um nome.").max(200),
  description: z.string().trim().min(1, "Descreva quando usar este agente (o roteador usa isto)."),
  providerId: z.string().uuid().nullish(),
  model: z.string().trim().nullish(),
  system_prompt: z.string().default(""),
  parentAgentId: z.string().uuid().nullish(),
  scope_permission: z.string().trim().nullish(),
  priority: z.number().int().default(0),
  active: z.boolean().default(true),
  is_default: z.boolean().default(false),
  toolIds: z.array(z.string().uuid()).default([]),
});
export type AgentInput = z.infer<typeof agentSchema>;

export async function saveAgentCore(db: AgentDb, a: AgentInput, createdBy: string | null): Promise<AgentCoreResult> {
  if (a.id && a.parentAgentId === a.id) {
    return { ok: false, error: "Um agente não pode ser pai de si mesmo.", code: "validation" };
  }
  const linha = {
    key: a.key,
    name: a.name,
    description: a.description,
    provider_id: a.providerId ?? null,
    model: a.model?.trim() || null,
    system_prompt: a.system_prompt,
    parent_agent_id: a.parentAgentId ?? null,
    scope_permission: a.scope_permission?.trim() || null,
    priority: a.priority,
    active: a.active,
    is_default: a.is_default,
    updated_at: new Date().toISOString(),
  };

  let agentId: string;
  if (a.id) {
    const { error } = await db.from("ai_agents").update(linha).eq("id", a.id);
    if (error) {
      if (error.code === "23505") return { ok: false, error: "Já existe um agente com essa chave.", code: "duplicate" };
      return { ok: false, error: `Falha ao salvar: ${error.message}`, code: "db_error" };
    }
    agentId = a.id;
  } else {
    const { data, error } = await db
      .from("ai_agents")
      .insert({ ...linha, created_by: createdBy })
      .select("id")
      .single();
    if (error || !data) {
      if (error?.code === "23505") return { ok: false, error: "Já existe um agente com essa chave.", code: "duplicate" };
      return { ok: false, error: `Falha ao criar: ${error?.message}`, code: "db_error" };
    }
    agentId = data.id;
  }

  // Sincroniza as tools do agente: apaga as atuais e insere a seleção. O agente já
  // foi gravado; se o vínculo falhar, o cache é limpo mesmo assim.
  const { error: delErr } = await db.from("ai_agent_tools").delete().eq("agent_id", agentId);
  if (delErr) {
    invalidateBaseContext();
    return { ok: false, error: `Falha ao vincular tools: ${delErr.message}`, code: "db_error" };
  }
  const toolIds = [...new Set(a.toolIds)];
  if (toolIds.length) {
    const { error: insErr } = await db.from("ai_agent_tools").insert(toolIds.map((tool_id) => ({ agent_id: agentId, tool_id })));
    if (insErr) {
      invalidateBaseContext();
      return { ok: false, error: `Falha ao vincular tools: ${insErr.message}`, code: "db_error" };
    }
  }
  invalidateBaseContext();
  return { ok: true, id: agentId };
}

/** Vincula UMA tool a UM agente (aresta do mapa visual). Idempotente. */
export async function linkAgentToolCore(db: AgentDb, agentId: string, toolId: string): Promise<AgentCoreResult> {
  const { error } = await db
    .from("ai_agent_tools")
    .upsert({ agent_id: agentId, tool_id: toolId }, { onConflict: "agent_id,tool_id", ignoreDuplicates: true });
  if (error) return { ok: false, error: `Falha ao vincular: ${error.message}`, code: "db_error" };
  invalidateBaseContext();
  return { ok: true, id: agentId };
}

/** Remove o vínculo tool↔agente. */
export async function unlinkAgentToolCore(db: AgentDb, agentId: string, toolId: string): Promise<AgentCoreResult> {
  const { error } = await db.from("ai_agent_tools").delete().eq("agent_id", agentId).eq("tool_id", toolId);
  if (error) return { ok: false, error: `Falha ao desvincular: ${error.message}`, code: "db_error" };
  invalidateBaseContext();
  return { ok: true, id: agentId };
}

/** Exclui o agente. Vínculos com tools caem por cascade; agentes-filhos ficam com parent nulo. */
export async function deleteAgentCore(db: AgentDb, id: string): Promise<AgentCoreResult> {
  const { error } = await db.from("ai_agents").delete().eq("id", id);
  if (error) return { ok: false, error: `Falha ao excluir: ${error.message}`, code: "db_error" };
  invalidateBaseContext();
  return { ok: true, id };
}
