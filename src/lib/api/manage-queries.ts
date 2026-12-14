import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { tryDecryptSecret } from "@/lib/crypto/secrets";
import { intervalo, pagina, resumoCredencial, type Paginacao } from "@/lib/api/manage-read";
import { fetchAllPaged } from "@/lib/supabase/paginate";

/**
 * Consultas de LEITURA da API de gestão (Fase 2). Recebem o cliente de serviço:
 * quem chama já passou por `authorize(req, escopo)`. Nada daqui devolve valor de
 * segredo; credenciais saem por `resumoCredencial`. Listas filhas (vínculos) são
 * sempre filtradas pelo pai, então ficam abaixo do teto de 1.000 do PostgREST.
 * Contrato: docs/api-gestao-natcorp-sistema.md.
 */
type Db = SupabaseClient<Database>;

// ─────────────────────────────── Chatbots ───────────────────────────────────
const CHATBOT_COLS = "id, space_id, name, kind, public_key, allowed_origins, rate_limit, active, config, system_prompt, created_at";

async function slugs(db: Db, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { data } = await db.from("spaces").select("id, slug").in("id", [...new Set(ids)]);
  return new Map((data ?? []).map((s) => [s.id, s.slug]));
}

async function escoposChatbots(db: Db, ids: string[]): Promise<Map<string, string[]>> {
  const m = new Map<string, string[]>();
  if (!ids.length) return m;
  const { data } = await db.from("widget_key_spaces").select("widget_key_id, space_id").in("widget_key_id", ids);
  for (const r of data ?? []) m.set(r.widget_key_id, [...(m.get(r.widget_key_id) ?? []), r.space_id]);
  return m;
}

type ChatbotRow = { id: string; space_id: string; name: string; public_key: string; system_prompt: string | null } & Record<string, unknown>;

async function montarChatbots(db: Db, rows: ChatbotRow[]) {
  const esc = await escoposChatbots(db, rows.map((r) => r.id));
  const todosEspacos = rows.flatMap((r) => [r.space_id, ...(esc.get(r.id) ?? [])]);
  const sl = await slugs(db, todosEspacos);
  return rows.map((r) => ({
    ...r,
    // pk_ é pública por natureza (vai no HTML do cliente): sai inteira, decisão do contrato.
    documentacao: sl.get(r.space_id) ?? null,
    escopo: (esc.get(r.id) ?? []).map((sid) => ({ space_id: sid, slug: sl.get(sid) ?? null })),
  }));
}

export async function listarChatbots(db: Db, p: Paginacao, filtro: { spaceId?: string }) {
  let q = db.from("widget_keys").select(CHATBOT_COLS, { count: "exact" });
  if (filtro.spaceId) q = q.eq("space_id", filtro.spaceId);
  const { data, count, error } = await q.order("created_at").order("id").range(...intervalo(p));
  if (error) throw new Error(error.message);
  return pagina(await montarChatbots(db, (data ?? []) as unknown as ChatbotRow[]), count, p);
}

export async function lerChatbot(db: Db, id: string) {
  const { data, error } = await db.from("widget_keys").select(CHATBOT_COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return (await montarChatbots(db, [data as unknown as ChatbotRow]))[0]!;
}

// ─────────────────────────────── Persona ────────────────────────────────────
export async function lerPersona(db: Db, slug: string) {
  const { data, error } = await db.from("spaces").select("id, slug, name, chat_prompt").eq("slug", slug).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return { space_id: data.id, slug: data.slug, nome: data.name, persona: data.chat_prompt ?? "" };
}

// ─────────────────────────────── Bases ──────────────────────────────────────
const BASE_COLS =
  "id, base_code, name, active, base_url, credential_id, tool_routing, widget_paineis, perfis_endpoint, perfis_campo, created_at, updated_at";

type BaseRow = { id: string; credential_id: string | null } & Record<string, unknown>;

async function montarBases(db: Db, rows: BaseRow[]) {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const [{ data: creds }, { data: docs }, { data: rastreio }] = await Promise.all([
    db.from("ai_base_credentials").select("id, base_id, name, auth_type, active, provider, is_global").in("base_id", ids),
    db.from("ai_base_spaces").select("base_id, space_id, position").in("base_id", ids).order("position"),
    db.from("ai_base_tracking_keys").select("base_id, confirmada_em").in("base_id", ids),
  ]);
  const credIds = (creds ?? []).map((c) => c.id);
  const { data: segs } = credIds.length
    ? await db.from("ai_base_credential_secrets").select("credential_id, secret_enc").in("credential_id", credIds)
    : { data: [] as { credential_id: string; secret_enc: string | null }[] };
  const segPorCred = new Map((segs ?? []).map((s) => [s.credential_id, s.secret_enc]));
  const sl = await slugs(db, (docs ?? []).map((d) => d.space_id));

  return rows.map((r) => {
    const minhas = (creds ?? []).filter((c) => c.base_id === r.id);
    const resumos = minhas.map((c) => {
      const enc = segPorCred.get(c.id);
      return resumoCredencial(c, enc ? tryDecryptSecret(enc) : null);
    });
    const rk = (rastreio ?? []).find((k) => k.base_id === r.id);
    return {
      ...r,
      credencial: resumos.find((c) => c.id === r.credential_id) ?? null,
      credenciais: resumos,
      documentacoes: (docs ?? [])
        .filter((d) => d.base_id === r.id)
        .map((d) => ({ space_id: d.space_id, slug: sl.get(d.space_id) ?? null })),
      chave_rastreio: { existe: !!rk, confirmada_em: rk?.confirmada_em ?? null },
    };
  });
}

export async function listarBases(db: Db, p: Paginacao) {
  const { data, count, error } = await db
    .from("ai_bases")
    .select(BASE_COLS, { count: "exact" })
    .order("base_code")
    .order("id")
    .range(...intervalo(p));
  if (error) throw new Error(error.message);
  return pagina(await montarBases(db, (data ?? []) as unknown as BaseRow[]), count, p);
}

/** Aceita o id (uuid) ou o base_code. */
export async function acharBaseId(db: Db, idOuCodigo: string, ehId: boolean): Promise<string | null> {
  const { data } = await db.from("ai_bases").select("id").eq(ehId ? "id" : "base_code", idOuCodigo).maybeSingle();
  return data?.id ?? null;
}

export async function lerBase(db: Db, id: string) {
  const { data, error } = await db.from("ai_bases").select(BASE_COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return (await montarBases(db, [data as unknown as BaseRow]))[0]!;
}

// ─────────────────────────────── Ferramentas ────────────────────────────────
const TOOL_COLS =
  "id, key, name, description, descricao_usuario, selecionavel_no_chat, method, path_template, auth_type, params, response_hint, search_terms, active, always_include, prioridade, grupo_ambiguidade, endpoint_kind, external_url, credential_id, body_mode, guard, cache_ttl, cache_scope, loop, panel_scope, exclude_self, created_at, updated_at";

type ToolRow = { id: string } & Record<string, unknown>;

async function montarTools(db: Db, rows: ToolRow[], detalhe: boolean) {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  // Paginado: 200 tools x 15 bases passa do teto de 1.000 linhas do PostgREST.
  const [acessos, mods, { data: vence }] = await Promise.all([
    fetchAllPaged((de, ate) =>
      db
        .from("ai_base_tools")
        .select("tool_id, base_id, enabled, portais, empresas, perfis")
        .in("tool_id", ids)
        .order("tool_id")
        .order("base_id")
        .range(de, ate),
    ),
    fetchAllPaged((de, ate) =>
      db.from("ai_tool_modules").select("id, tool_id, modulo, submodulo").in("tool_id", ids).order("id").range(de, ate),
    ),
    detalhe
      ? db.from("ai_tool_priority_rules").select("winner_tool_id, loser_tool_id, modo, motivo").in("winner_tool_id", ids)
      : Promise.resolve({ data: [] as { winner_tool_id: string; loser_tool_id: string; modo: string; motivo: string | null }[] }),
  ]);
  const baseIds = [...new Set((acessos ?? []).map((a) => a.base_id))];
  const { data: bases } = baseIds.length
    ? await db.from("ai_bases").select("id, base_code").in("id", baseIds)
    : { data: [] as { id: string; base_code: string }[] };
  const codigo = new Map((bases ?? []).map((b) => [b.id, b.base_code]));

  return rows.map((r) => ({
    ...r,
    bases: (acessos ?? [])
      .filter((a) => a.tool_id === r.id)
      .map((a) => ({ base_id: a.base_id, base_code: codigo.get(a.base_id) ?? null, ativa: a.enabled, portais: a.portais, empresas: a.empresas, perfis: a.perfis })),
    modulos: (mods ?? []).filter((m) => m.tool_id === r.id).map((m) => ({ modulo: m.modulo, submodulo: m.submodulo })),
    ...(detalhe
      ? {
          vence_de: (vence ?? [])
            .filter((v) => v.winner_tool_id === r.id)
            .map((v) => ({ tool_id: v.loser_tool_id, modo: v.modo, motivo: v.motivo })),
        }
      : {}),
  }));
}

export async function listarTools(db: Db, p: Paginacao, filtro: { baseId?: string }) {
  let q = db.from("ai_tools").select(TOOL_COLS, { count: "exact" });
  if (filtro.baseId) {
    const { data: liga } = await db.from("ai_base_tools").select("tool_id").eq("base_id", filtro.baseId);
    const ids = (liga ?? []).map((l) => l.tool_id);
    if (!ids.length) return pagina([], 0, p);
    q = q.in("id", ids);
  }
  const { data, count, error } = await q.order("key").order("id").range(...intervalo(p));
  if (error) throw new Error(error.message);
  return pagina(await montarTools(db, (data ?? []) as unknown as ToolRow[], false), count, p);
}

export async function lerTool(db: Db, id: string) {
  const { data, error } = await db.from("ai_tools").select(`${TOOL_COLS}, system_prompt`).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return (await montarTools(db, [data as unknown as ToolRow], true))[0]!;
}

// ─────────────────────────────── Agentes ────────────────────────────────────
const AGENT_COLS =
  "id, key, name, description, provider_id, model, system_prompt, parent_agent_id, scope_permission, priority, active, is_default, requires_perfil, publico, created_at, updated_at";

type AgentRow = { id: string } & Record<string, unknown>;

async function montarAgentes(db: Db, rows: AgentRow[]) {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const liga = await fetchAllPaged((de, ate) =>
    db.from("ai_agent_tools").select("agent_id, tool_id").in("agent_id", ids).order("agent_id").order("tool_id").range(de, ate),
  );
  return rows.map((r) => ({ ...r, tool_ids: (liga ?? []).filter((l) => l.agent_id === r.id).map((l) => l.tool_id) }));
}

export async function listarAgentes(db: Db, p: Paginacao) {
  const { data, count, error } = await db
    .from("ai_agents")
    .select(AGENT_COLS, { count: "exact" })
    .order("key")
    .order("id")
    .range(...intervalo(p));
  if (error) throw new Error(error.message);
  return pagina(await montarAgentes(db, (data ?? []) as unknown as AgentRow[]), count, p);
}

export async function lerAgente(db: Db, id: string) {
  const { data, error } = await db.from("ai_agents").select(AGENT_COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return (await montarAgentes(db, [data as unknown as AgentRow]))[0]!;
}

/**
 * Chatbot no FORMATO DE ENTRADA do núcleo (`widgetUpsertSchema`), para o PATCH
 * mesclar o pedido parcial com o estado atual e validar o resultado inteiro.
 */
export async function chatbotComoEntrada(db: Db, id: string) {
  const { data } = await db
    .from("widget_keys")
    .select("id, space_id, name, allowed_origins, rate_limit, active, config, kind, system_prompt")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const { data: esc } = await db.from("widget_key_spaces").select("space_id").eq("widget_key_id", id);
  return {
    id: data.id,
    spaceId: data.space_id,
    name: data.name,
    allowedOrigins: data.allowed_origins ?? [],
    rateLimit: data.rate_limit,
    active: data.active,
    config: (data.config ?? {}) as Record<string, unknown>,
    kind: data.kind,
    // a dona entra sempre no escopo gravado; no formato de entrada ela é implícita
    scopeSpaceIds: (esc ?? []).map((e) => e.space_id).filter((s) => s !== data.space_id),
    systemPrompt: data.system_prompt,
  };
}

/** Quantos registros dependem de um chatbot (o 409 do DELETE mostra isso antes de apagar). */
export async function dependenciasChatbot(db: Db, id: string) {
  const conta = async (t: "widget_key_spaces" | "widget_datasets" | "widget_saved_reports" | "widget_analysis_jobs") => {
    const { count } = await db.from(t).select("widget_key_id", { count: "exact", head: true }).eq("widget_key_id", id);
    return count ?? 0;
  };
  const [escopo, datasets, relatorios, analises] = await Promise.all([
    conta("widget_key_spaces"),
    conta("widget_datasets"),
    conta("widget_saved_reports"),
    conta("widget_analysis_jobs"),
  ]);
  return {
    escopo_apagado: escopo,
    // ON DELETE SET NULL: não somem, mas perdem o vínculo com o chatbot
    perdem_vinculo: { conjuntos_de_dados: datasets, relatorios_salvos: relatorios, analises: analises },
  };
}

// ─────────── Fase 4a: carregar no FORMATO DE ENTRADA dos núcleos + dependências ───────────
const TOOL_ENTRADA_COLS =
  "id, key, name, description, descricao_usuario, selecionavel_no_chat, method, path_template, auth_type, params, response_hint, search_terms, active, always_include, prioridade, grupo_ambiguidade, endpoint_kind, external_url, credential_id, system_prompt, body_mode, guard, cache_ttl, cache_scope, loop, panel_scope, exclude_self";

/** Ferramenta no formato de `toolSchema`, com bases, módulos e desempates atuais. */
export async function toolComoEntrada(db: Db, id: string) {
  const { data } = await db.from("ai_tools").select(TOOL_ENTRADA_COLS).eq("id", id).maybeSingle();
  if (!data) return null;
  const [{ data: acessos }, { data: mods }, { data: vence }] = await Promise.all([
    db.from("ai_base_tools").select("base_id, portais, empresas, perfis").eq("tool_id", id),
    db.from("ai_tool_modules").select("modulo, submodulo").eq("tool_id", id),
    db.from("ai_tool_priority_rules").select("loser_tool_id, modo, motivo").eq("winner_tool_id", id),
  ]);
  const row = data as unknown as Record<string, unknown>;
  const entrada: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) if (v !== null) entrada[k] = v;
  return {
    ...entrada,
    id,
    bases: (acessos ?? []).map((a) => ({ id: a.base_id, portais: a.portais ?? [], empresas: a.empresas ?? [], perfis: a.perfis ?? [] })),
    modulos: (mods ?? []).map((m) => ({ modulo: m.modulo, submodulo: m.submodulo })),
    vence_de: (vence ?? []).map((v) => ({ tool_id: v.loser_tool_id, modo: v.modo, motivo: v.motivo })),
  } as Record<string, unknown> & { id: string; active?: boolean };
}

/** O que some ou muda ao apagar uma ferramenta (tudo cai por CASCADE). */
export async function dependenciasTool(db: Db, id: string) {
  const conta = async (t: "ai_base_tools" | "ai_agent_tools" | "ai_tool_modules", col = "tool_id") => {
    const { count } = await db.from(t).select(col, { count: "exact", head: true }).eq(col, id);
    return count ?? 0;
  };
  const [bases, agentes, modulos, venc, perd] = await Promise.all([
    conta("ai_base_tools"),
    conta("ai_agent_tools"),
    conta("ai_tool_modules"),
    db.from("ai_tool_priority_rules").select("winner_tool_id", { count: "exact", head: true }).eq("winner_tool_id", id),
    db.from("ai_tool_priority_rules").select("loser_tool_id", { count: "exact", head: true }).eq("loser_tool_id", id),
  ]);
  const { data: ag } = await db.from("ai_agent_tools").select("agent_id").eq("tool_id", id);
  return {
    acessos_por_base: bases,
    vinculos_com_agentes: agentes,
    agent_ids: (ag ?? []).map((a) => a.agent_id),
    modulos,
    regras_de_desempate: (venc.count ?? 0) + (perd.count ?? 0),
  };
}

/** Agente no formato de `agentSchema` (camelCase do admin), com as ferramentas atuais. */
export async function agenteComoEntrada(db: Db, id: string) {
  const { data } = await db
    .from("ai_agents")
    .select("id, key, name, description, provider_id, model, system_prompt, parent_agent_id, scope_permission, priority, active, is_default")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const liga = await fetchAllPaged((de, ate) =>
    db.from("ai_agent_tools").select("tool_id").eq("agent_id", id).order("tool_id").range(de, ate),
  );
  return {
    id: data.id,
    key: data.key,
    name: data.name,
    description: data.description ?? "",
    providerId: data.provider_id,
    model: data.model,
    system_prompt: data.system_prompt ?? "",
    parentAgentId: data.parent_agent_id,
    scope_permission: data.scope_permission,
    priority: data.priority,
    active: data.active,
    is_default: data.is_default,
    toolIds: liga.map((l) => l.tool_id),
  };
}

export async function dependenciasAgente(db: Db, id: string) {
  const [{ count: tools }, { data: filhos }] = await Promise.all([
    db.from("ai_agent_tools").select("agent_id", { count: "exact", head: true }).eq("agent_id", id),
    db.from("ai_agents").select("id, key").eq("parent_agent_id", id),
  ]);
  return { vinculos_com_ferramentas: tools ?? 0, agentes_filhos_ficam_sem_pai: (filhos ?? []).map((f) => f.key) };
}
