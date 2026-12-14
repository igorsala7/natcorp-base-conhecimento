"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/permissions";
import { audit } from "@/lib/auth/audit";
import {
  agentSchema,
  saveAgentCore,
  linkAgentToolCore,
  unlinkAgentToolCore,
  deleteAgentCore,
} from "@/lib/integrations/agent-core";
import type { IntegResult } from "./actions";

/**
 * Portão do ADMIN para os agentes: sessão + RBAC + auditoria + revalidate.
 * A regra mora em `@/lib/integrations/agent-core`, a mesma da API de gestão.
 */
async function garantirPermissao(): Promise<string | null> {
  try {
    await requirePermission("integrations.manage", null);
    return null;
  } catch {
    return "Sem permissão para gerenciar integrações.";
  }
}

export async function saveAgent(input: unknown): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = agentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const a = parsed.data;

  const supabase = await createClient();
  let createdBy: string | null = null;
  if (!a.id) {
    const { data: { user } } = await supabase.auth.getUser();
    createdBy = user?.id ?? null;
  }
  const r = await saveAgentCore(supabase, a, createdBy);
  if (!r.ok) return { ok: false, error: r.error };

  await audit({
    action: a.id ? "integrations.agent.update" : "integrations.agent.create",
    entityType: "ai_agent",
    entityId: r.id,
    spaceId: null,
    after: { key: a.key, tools: new Set(a.toolIds).size },
  });
  revalidatePath("/admin/integracoes");
  return { ok: true, id: r.id };
}

/** Vincula UMA tool a UM agente (aresta do mapa visual). Idempotente. */
export async function linkAgentTool(agentId: string, toolId: string): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  if (!z.string().uuid().safeParse(agentId).success || !z.string().uuid().safeParse(toolId).success) {
    return { ok: false, error: "IDs inválidos." };
  }
  const supabase = await createClient();
  const r = await linkAgentToolCore(supabase, agentId, toolId);
  if (!r.ok) return { ok: false, error: r.error };
  await audit({ action: "integrations.agent_tool.link", entityType: "ai_agent_tool", entityId: `${agentId}:${toolId}`, spaceId: null });
  revalidatePath("/admin/integracoes");
  return { ok: true };
}

/** Remove o vínculo tool↔agente (apagar a aresta). */
export async function unlinkAgentTool(agentId: string, toolId: string): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const supabase = await createClient();
  const r = await unlinkAgentToolCore(supabase, agentId, toolId);
  if (!r.ok) return { ok: false, error: r.error };
  await audit({ action: "integrations.agent_tool.unlink", entityType: "ai_agent_tool", entityId: `${agentId}:${toolId}`, spaceId: null });
  revalidatePath("/admin/integracoes");
  return { ok: true };
}

export async function deleteAgent(id: string): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const supabase = await createClient();
  const r = await deleteAgentCore(supabase, id);
  if (!r.ok) return { ok: false, error: r.error };
  await audit({ action: "integrations.agent.delete", entityType: "ai_agent", entityId: id, spaceId: null });
  revalidatePath("/admin/integracoes");
  return { ok: true };
}
