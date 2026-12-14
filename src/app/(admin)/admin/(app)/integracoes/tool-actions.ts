"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/permissions";
import { audit } from "@/lib/auth/audit";
import type { Json } from "@/lib/database.types";
import type { IntegResult } from "./actions";
import { listarPerfis } from "@/lib/integrations/perfis";
import { syncToolEmbedding, syncToolBaseEmbeddings } from "@/lib/integrations/tool-catalog";
import { invalidateBaseContext } from "@/lib/integrations/resolve";
import { toolSchema, loopSchema, panelScopeSchema } from "@/lib/integrations/tool-rules";
import { saveToolCore, deleteToolCore } from "@/lib/integrations/tool-core";

async function garantirPermissao(): Promise<string | null> {
  try {
    await requirePermission("integrations.manage", null);
    return null;
  } catch {
    return "Sem permissão para gerenciar integrações.";
  }
}

// Schemas e regra de gravação em @/lib/integrations/tool-rules + tool-core, a
// mesma da API de gestão. Aqui fica só o portão: sessão, RBAC, auditoria e revalidate.
export async function saveTool(input: unknown): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = toolSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const t = parsed.data;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const r = await saveToolCore(supabase, t, user?.id ?? null);
  if (!r.ok) {
    // O desempate pode falhar com a tool JÁ gravada: a tela recarrega para mostrar o estado real.
    if (r.id) revalidatePath("/admin/integracoes");
    return { ok: false, error: r.error };
  }

  await audit({
    action: t.id ? "integrations.tool.update" : "integrations.tool.create",
    entityType: "ai_tool",
    entityId: r.id,
    spaceId: null,
    after: {
      key: t.key,
      endpoint_kind: t.endpoint_kind,
      bases: t.bases?.length,
      modulos: t.modulos?.length,
      prioridade: t.prioridade,
      grupo_ambiguidade: t.grupo_ambiguidade?.trim() || null,
      vence_de: t.vence_de?.length,
    },
  });
  revalidatePath("/admin/integracoes");
  return { ok: true, id: r.id };
}

/**
 * Atualiza flags de nível-tool (catálogo, global) de UMA ou VÁRIAS tools de uma
 * vez — usado pela edição inline da tabela e pela edição em lote (Fase C). Só
 * grava os campos ENVIADOS (patch parcial). `loop: null` desliga o loop.
 */
const flagsSchema = z
  .object({
    toolIds: z.array(z.string().uuid()).min(1, "Selecione ao menos uma tool."),
    active: z.boolean().optional(),
    always_include: z.boolean().optional(),
    loop: loopSchema.nullable().optional(),
    cache_ttl: z.number().int().min(0).nullable().optional(),
    panel_scope: panelScopeSchema,
    exclude_self: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.active !== undefined ||
      v.always_include !== undefined ||
      v.loop !== undefined ||
      v.cache_ttl !== undefined ||
      v.panel_scope !== undefined ||
      v.exclude_self !== undefined,
    { message: "Nada para alterar." },
  );

export async function setToolFlags(input: unknown): Promise<IntegResult & { count?: number }> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = flagsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { toolIds, active, always_include, loop, cache_ttl, panel_scope, exclude_self } = parsed.data;

  const patch: {
    updated_at: string;
    active?: boolean;
    always_include?: boolean;
    loop?: Json;
    cache_ttl?: number | null;
    panel_scope?: Json;
    exclude_self?: boolean;
  } = { updated_at: new Date().toISOString() };
  if (active !== undefined) patch.active = active;
  if (always_include !== undefined) patch.always_include = always_include;
  if (loop !== undefined) patch.loop = (loop ?? null) as unknown as Json;
  // 0 (ou vazio) desliga o cache → grava NULL.
  if (cache_ttl !== undefined) patch.cache_ttl = cache_ttl && cache_ttl > 0 ? cache_ttl : null;
  if (panel_scope !== undefined) patch.panel_scope = (panel_scope ?? null) as unknown as Json;
  if (exclude_self !== undefined) patch.exclude_self = exclude_self;

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("ai_tools")
    .update(patch, { count: "exact" })
    .in("id", [...new Set(toolIds)]);
  if (error) return { ok: false, error: `Falha ao salvar: ${error.message}` };
  await audit({
    action: "integrations.tool.flags",
    entityType: "ai_tool",
    entityId: toolIds.length === 1 ? toolIds[0] : `${toolIds.length} tools`,
    spaceId: null,
    after: {
      active,
      always_include,
      loop: loop === undefined ? undefined : !!loop,
      cache_ttl,
      panel_scope: panel_scope === undefined ? undefined : panel_scope,
      exclude_self,
      count: count ?? toolIds.length,
    },
  });
  invalidateBaseContext();
  revalidatePath("/admin/integracoes");
  return { ok: true, count: count ?? toolIds.length };
}

// ───────────────────────── Edição em LOTE (Fase C) ──────────────────────────

const moduleTagSchema = z.object({ modulo: z.string().trim().min(1), submodulo: z.string().trim().nullish() });

/** Adiciona/remove tags de módulo em VÁRIAS tools de uma vez (roteamento). */
const bulkModulesSchema = z.object({
  toolIds: z.array(z.string().uuid()).min(1, "Selecione ao menos uma tool."),
  op: z.enum(["add", "remove"]),
  modulos: z.array(moduleTagSchema).min(1, "Escolha ao menos um módulo."),
});

export async function bulkSetToolModules(input: unknown): Promise<IntegResult & { count?: number }> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = bulkModulesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { toolIds, op, modulos } = parsed.data;
  const ids = [...new Set(toolIds)];
  const supabase = await createClient();

  for (const m of modulos) {
    const submodulo = m.submodulo?.trim() || null;
    // Sempre remove primeiro (idempotência do 'add', ação do 'remove').
    let del = supabase.from("ai_tool_modules").delete().in("tool_id", ids).eq("modulo", m.modulo);
    del = submodulo === null ? del.is("submodulo", null) : del.eq("submodulo", submodulo);
    const { error: delErr } = await del;
    if (delErr) return { ok: false, error: `Falha: ${delErr.message}` };
    if (op === "add") {
      const { error: insErr } = await supabase
        .from("ai_tool_modules")
        .insert(ids.map((tool_id) => ({ tool_id, modulo: m.modulo, submodulo })));
      if (insErr) return { ok: false, error: `Falha: ${insErr.message}` };
    }
  }
  await audit({ action: "integrations.tool.bulk_modules", entityType: "ai_tool", entityId: `${ids.length} tools`, spaceId: null, after: { op, modulos: modulos.length } });
  invalidateBaseContext();
  revalidatePath("/admin/integracoes");
  return { ok: true, count: ids.length };
}

/** União/diferença case-insensitive, preservando a ordem e os valores atuais. */
function mergeList(cur: string[], op: "add" | "remove", vals: string[]): string[] {
  if (vals.length === 0) return cur;
  const alvo = new Set(vals.map((s) => s.toLowerCase()));
  if (op === "remove") return cur.filter((x) => !alvo.has(x.toLowerCase()));
  const out = [...cur];
  const seen = new Set(cur.map((s) => s.toLowerCase()));
  for (const v of vals) {
    const k = v.toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push(v); }
  }
  return out;
}

/**
 * Adiciona/remove PORTAL/EMPRESA/PERFIL da allowlist de VÁRIAS tools numa base.
 * Listas vazias não mexem naquela dimensão. Tools não ativas na base são PULADAS,
 * a menos que `ativar` (só faz sentido no 'add'), que as cria já ativas.
 */
const bulkAccessSchema = z
  .object({
    toolIds: z.array(z.string().uuid()).min(1, "Selecione ao menos uma tool."),
    baseId: z.string().uuid(),
    op: z.enum(["add", "remove"]),
    portais: z.array(z.string().trim().min(1).max(20)).default([]),
    empresas: z.array(z.string().trim().min(1).max(40)).default([]),
    perfis: z.array(z.string().trim().min(1).max(80)).default([]),
    ativar: z.boolean().default(false),
  })
  .refine((v) => v.portais.length + v.empresas.length + v.perfis.length > 0, {
    message: "Informe ao menos um portal, empresa ou perfil.",
  });

export async function bulkSetToolAccess(
  input: unknown,
): Promise<IntegResult & { count?: number; puladas?: number }> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = bulkAccessSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { toolIds, baseId, op, portais, empresas, perfis, ativar } = parsed.data;
  const ids = [...new Set(toolIds)];
  const supabase = await createClient();

  const { data: existentes } = await supabase
    .from("ai_base_tools")
    .select("tool_id, portais, empresas, perfis")
    .eq("base_id", baseId)
    .in("tool_id", ids);
  const porTool = new Map((existentes ?? []).map((r) => [r.tool_id, r]));

  let aplicadas = 0;
  let puladas = 0;
  for (const toolId of ids) {
    const row = porTool.get(toolId);
    if (!row) {
      if (op !== "add" || !ativar) { puladas++; continue; }
      const { error } = await supabase.from("ai_base_tools").insert({
        base_id: baseId,
        tool_id: toolId,
        enabled: true,
        portais: mergeList([], "add", portais),
        empresas: mergeList([], "add", empresas),
        perfis: mergeList([], "add", perfis),
      });
      if (error) return { ok: false, error: `Falha: ${error.message}` };
      aplicadas++;
      continue;
    }
    const { error } = await supabase
      .from("ai_base_tools")
      .update({
        portais: mergeList(row.portais ?? [], op, portais),
        empresas: mergeList(row.empresas ?? [], op, empresas),
        perfis: mergeList(row.perfis ?? [], op, perfis),
      })
      .eq("base_id", baseId)
      .eq("tool_id", toolId);
    if (error) return { ok: false, error: `Falha: ${error.message}` };
    aplicadas++;
  }
  await audit({ action: "integrations.tool.bulk_access", entityType: "ai_base_tool", entityId: `${aplicadas} tools`, spaceId: null, after: { baseId, op, portais, empresas, perfis, ativar, aplicadas, puladas } });
  invalidateBaseContext();
  revalidatePath("/admin/integracoes");
  return { ok: true, count: aplicadas, puladas };
}

/**
 * DUPLICA uma tool para facilitar cadastrar outra parecida: copia TODOS os campos
 * (método, caminho, parâmetros, guard, loop, prompt…), os vínculos de base (ativações +
 * allowlists portal/empresa/perfil) e as tags de módulo. A cópia nasce com chave única
 * (`<key>_copia`) e INATIVA — assim não dispara no chat até o admin ajustar e ativar.
 */
export async function duplicateTool(id: string): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Ferramenta inválida." };
  const supabase = await createClient();

  const { data: orig, error: e0 } = await supabase
    .from("ai_tools")
    .select(
      "key, name, description, descricao_usuario, selecionavel_no_chat, search_terms, method, path_template, auth_type, params, response_hint, always_include, endpoint_kind, external_url, credential_id, system_prompt, body_mode, guard, cache_ttl, cache_scope, loop, panel_scope, exclude_self",
    )
    .eq("id", id)
    .single();
  if (e0 || !orig) return { ok: false, error: "Ferramenta não encontrada." };

  // Chave única: <key>_copia, _copia2, _copia3… (respeita o teto de 80 chars).
  const bruta = orig.key.slice(0, 72);
  const { data: existentes } = await supabase.from("ai_tools").select("key").ilike("key", `${bruta}_copia%`);
  const usadas = new Set((existentes ?? []).map((r) => r.key));
  let novaKey = `${bruta}_copia`;
  for (let n = 2; usadas.has(novaKey); n++) novaKey = `${bruta}_copia${n}`;

  const { data: { user } } = await supabase.auth.getUser();
  const nome = `${orig.name} (cópia)`.slice(0, 200);
  const now = new Date().toISOString();
  const { data: nova, error: e1 } = await supabase
    .from("ai_tools")
    .insert({ ...orig, key: novaKey, name: nome, active: false, created_by: user?.id ?? null, created_at: now, updated_at: now })
    .select("id")
    .single();
  if (e1 || !nova) {
    if (e1?.code === "23505") return { ok: false, error: "Conflito de chave ao duplicar — tente novamente." };
    return { ok: false, error: `Falha ao duplicar: ${e1?.message}` };
  }

  // Vínculos de base (ativações + allowlists) e tags de módulo.
  const { data: bases } = await supabase.from("ai_base_tools").select("base_id, enabled, portais, empresas, perfis").eq("tool_id", id);
  if (bases?.length) await supabase.from("ai_base_tools").insert(bases.map((b) => ({ ...b, tool_id: nova.id })));
  const { data: mods } = await supabase.from("ai_tool_modules").select("modulo, submodulo").eq("tool_id", id);
  if (mods?.length) await supabase.from("ai_tool_modules").insert(mods.map((m) => ({ ...m, tool_id: nova.id })));

  await syncToolEmbedding(supabase, nova.id, nome, orig.description);
  await audit({ action: "integrations.tool.duplicate", entityType: "ai_tool", entityId: nova.id, spaceId: null, after: { from: id, key: novaKey } });
  invalidateBaseContext();
  revalidatePath("/admin/integracoes");
  return { ok: true, id: nova.id };
}

export async function deleteTool(id: string): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const supabase = await createClient();
  const r = await deleteToolCore(supabase, id);
  if (!r.ok) return { ok: false, error: r.error };
  await audit({ action: "integrations.tool.delete", entityType: "ai_tool", entityId: id, spaceId: null });
  revalidatePath("/admin/integracoes");
  return { ok: true };
}

// ─────────── Ativação de UMA tool em UMA base (ai_base_tools.enabled) ─────────
// A URL base e a credencial vivem na base/tool (não mais aqui); resta só o flag.
const baseToolSchema = z.object({
  baseId: z.string().uuid(),
  toolId: z.string().uuid(),
  enabled: z.boolean().default(true),
});

export async function setBaseTool(input: unknown): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = baseToolSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { baseId, toolId, enabled } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase
    .from("ai_base_tools")
    .upsert({ base_id: baseId, tool_id: toolId, enabled }, { onConflict: "base_id,tool_id" });
  if (error) return { ok: false, error: `Falha ao salvar: ${error.message}` };
  await audit({ action: "integrations.base_tool.set", entityType: "ai_base_tool", entityId: `${baseId}:${toolId}`, spaceId: null, after: { enabled } });
  invalidateBaseContext();
  revalidatePath("/admin/integracoes");
  return { ok: true };
}

export async function removeBaseTool(baseId: string, toolId: string): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const supabase = await createClient();
  const { error } = await supabase.from("ai_base_tools").delete().eq("base_id", baseId).eq("tool_id", toolId);
  if (error) return { ok: false, error: `Falha ao remover: ${error.message}` };
  await audit({ action: "integrations.base_tool.remove", entityType: "ai_base_tool", entityId: `${baseId}:${toolId}`, spaceId: null });
  invalidateBaseContext();
  revalidatePath("/admin/integracoes");
  return { ok: true };
}

// ─────── Perfis do cliente (API da base) para popular a allowlist (#4) ────────
export async function listarPerfisDaBase(
  baseId: string,
): Promise<{ ok: boolean; perfis?: string[]; error?: string }> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  if (!z.string().uuid().safeParse(baseId).success) return { ok: false, error: "Base inválida." };
  try {
    return { ok: true, perfis: await listarPerfis(baseId) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao buscar perfis." };
  }
}

// ───────────────── Acesso por BASE: liberar/bloquear tools em lote ───────────
const acessoBaseSchema = z.object({
  baseId: z.string().uuid(),
  ligar: z.array(z.string().uuid()).default([]),
  desligar: z.array(z.string().uuid()).default([]),
});

/**
 * Define, de uma vez, QUAIS tools a base enxerga.
 *
 * Existe porque a via anterior era abrir o diálogo de cada tool e mexer no
 * seletor de bases: com 118 tools, configurar um cliente novo custava 118
 * diálogos. Aqui a tela manda só o DIFF, e uma base inteira vira duas
 * instruções.
 *
 * Semântica do banco: o runtime lê `ai_base_tools` com `enabled = true`
 * (resolve.ts), entao LINHA AUSENTE = tool indisponivel. Liberar exige criar
 * linha; bloquear é `enabled = false`, e não `delete` — apagar levaria junto a
 * `base_url`, a credencial própria e as allowlists de portal/perfil daquela
 * tool naquela base, que sao trabalho manual de recuperar.
 */
export async function setBaseToolAccess(
  input: unknown,
): Promise<IntegResult & { ligadas?: number; desligadas?: number }> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = acessoBaseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const { baseId } = parsed.data;
  const ligar = [...new Set(parsed.data.ligar)];
  const desligar = [...new Set(parsed.data.desligar)].filter((id) => !ligar.includes(id));
  if (!ligar.length && !desligar.length) return { ok: true, ligadas: 0, desligadas: 0 };

  const supabase = await createClient();
  const { data: base } = await supabase.from("ai_bases").select("base_code").eq("id", baseId).maybeSingle();
  if (!base) return { ok: false, error: "Base não encontrada." };

  // Quais já têm linha: as que têm sofrem UPDATE (preserva configuração), as que
  // não têm sofrem INSERT.
  const alvos = [...ligar, ...desligar];
  const { data: existentes } = await supabase
    .from("ai_base_tools")
    .select("tool_id")
    .eq("base_id", baseId)
    .in("tool_id", alvos);
  const comLinha = new Set((existentes ?? []).map((r) => r.tool_id));

  const inserir = ligar.filter((id) => !comLinha.has(id));
  const atualizarOn = ligar.filter((id) => comLinha.has(id));
  // Desligar o que não tem linha é no-op: ausência já significa indisponível.
  const atualizarOff = desligar.filter((id) => comLinha.has(id));

  if (inserir.length) {
    const { error } = await supabase
      .from("ai_base_tools")
      .insert(inserir.map((tool_id) => ({ base_id: baseId, tool_id, enabled: true })));
    if (error) return { ok: false, error: `Falha ao liberar: ${error.message}` };
  }
  for (const [ids, enabled] of [[atualizarOn, true], [atualizarOff, false]] as const) {
    if (!ids.length) continue;
    const { error } = await supabase
      .from("ai_base_tools")
      .update({ enabled })
      .eq("base_id", baseId)
      .in("tool_id", ids);
    if (error) return { ok: false, error: `Falha ao gravar: ${error.message}` };
  }

  // Sem isto a mudança demora até 60s para valer (cache de contexto da base) —
  // tempo suficiente para alguém concluir que "não funcionou" e mexer de novo.
  invalidateBaseContext(base.base_code);
  // O vetor de seleção é POR BASE (enriquecido com a ontologia do cliente).
  // Tool liberada sem vetor não é escolhida pelo roteador: estaria liberada na
  // tela e invisível no chat, que é o pior dos dois mundos.
  if (ligar.length) {
    try {
      await syncToolBaseEmbeddings(supabase, base.base_code, { toolIds: ligar });
    } catch (e) {
      console.error("[acesso-base] embeddings falharam:", e);
    }
  }

  await audit({
    action: "integrations.base.tools",
    entityType: "ai_base",
    entityId: baseId,
    spaceId: null,
    after: { ligadas: ligar.length, desligadas: atualizarOff.length },
  });
  revalidatePath("/admin/integracoes");
  return { ok: true, ligadas: ligar.length, desligadas: atualizarOff.length };
}
