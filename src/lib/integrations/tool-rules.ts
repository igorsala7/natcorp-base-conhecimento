import { z } from "zod";
import type { Json } from "@/lib/database.types";
import { interpretarChamada } from "./oracle-call";

/**
 * Regras PURAS das ferramentas (`ai_tools`): schemas e montagem da linha.
 * Usadas por `tool-core.ts`, que serve ao admin e à API de gestão.
 * Ver docs/api-gestao-natcorp-sistema.md.
 */

// ─────────────────────────────── Params ─────────────────────────────────────
export const paramSchema = z.object({
  nome: z.string().trim().min(1, "Todo parâmetro precisa de nome."),
  descricao: z.string().trim().default(""),
  tipo: z.enum(["string", "number", "date", "enum", "boolean"]),
  origem: z.enum(["modelo", "identidade", "fixo", "credencial", "pessoa"]),
  obrigatorio: z.boolean().default(false),
  local: z.enum(["query", "path", "body", "header", "none"]).default("query"),
  mascara: z.string().nullish(),
  opcoes: z.array(z.string()).optional(),
  campoIdentidade: z.enum(["usuario", "cod_empresa", "matricula", "perfil", "portal", "cpf", "base"]).nullish(),
  valorFixo: z.string().nullish(),
  campoCredencial: z.string().nullish(),
  // Preserva o segmento composto no path (ex.: enum "empresa/filial" do bi_risco): sem
  // isto, o Zod removia rawPath ao salvar e o {agrupamento} quebrava (barras encodadas).
  rawPath: z.boolean().nullish(),
});

/** Loop/expansão: ver LoopConfig / ai_tools.loop. `month` usa from/to; `values` só param. */
export const loopSchema = z.object({
  unit: z.enum(["month", "values", "batch"]),
  param: z.string().trim().min(1),
  from: z.string().trim().nullish(),
  to: z.string().trim().nullish(),
  max: z.number().int().positive().nullish(),
});

/**
 * Escopo de dados por painel (PO/PG/PC/PCAND): ver ai_tools.panel_scope / panel-scope.ts.
 * PCAND (candidato) faltava aqui até 14/12: o Zod DESCARTAVA a chave ao salvar, então
 * salvar uma tool liberada ao candidato tirava o acesso dele em silêncio (sem PCAND o
 * chat assume "nenhum"), e o seletor "CAND" da tela nunca chegava ao banco.
 */
const escopoPainelEnum = z.enum(["todos", "equipe", "proprios", "nenhum"]);
export const panelScopeSchema = z
  .object({
    PO: escopoPainelEnum.optional(),
    PG: escopoPainelEnum.optional(),
    PC: escopoPainelEnum.optional(),
    PCAND: escopoPainelEnum.optional(),
  })
  .nullish();

export const toolSchema = z.object({
  id: z.string().uuid().optional(),
  key: z
    .string()
    .trim()
    .min(1, "Informe uma chave.")
    .max(80)
    .regex(/^[a-z0-9_]+$/, "Chave: só minúsculas, números e _."),
  name: z.string().trim().min(1, "Informe um nome.").max(200),
  description: z.string().trim().min(1, "Descreva o que a API faz (a IA usa isto)."),
  /** 1-2 frases MOSTRADAS ao usuário nos botões do chat. Vazio = só o título. */
  descricao_usuario: z.string().trim().max(220, "A descrição para o usuário passa de 220 caracteres.").default(""),
  /** false = uso interno do agente: some das listagens do chat, segue disponível ao modelo. */
  selecionavel_no_chat: z.boolean().default(true),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  path_template: z.string().trim().default(""),
  // Mesmo conjunto do CHECK do banco (migration 20260809160000). Sem oauth2_user aqui,
  // as 10 ferramentas da Microsoft (ms_*) não podiam ser salvas no editor (até 14/12).
  auth_type: z.enum(["none", "basic", "api_key", "bearer", "oauth2", "oauth2_user", "oracle"]),
  params: z.array(paramSchema).default([]),
  response_hint: z.string().trim().nullish(),
  search_terms: z.string().trim().nullish(),
  active: z.boolean().default(true),
  // Roteamento por assunto (Opção A): essencial (entra sempre) + tags de módulo.
  always_include: z.boolean().default(false),
  modulos: z
    .array(z.object({ modulo: z.string().trim().min(1), submodulo: z.string().trim().nullish() }))
    .optional(),
  /**
   * Desempate de ambiguidade. `prioridade` só compete dentro do mesmo
   * `grupo_ambiguidade`; `vence_de` são as regras PAREADAS desta tool (ela é a
   * vencedora). `undefined` = não mexe nas regras.
   */
  prioridade: z.number().int().min(-99).max(99).default(0),
  grupo_ambiguidade: z.string().trim().max(80).nullish(),
  vence_de: z
    .array(z.object({ tool_id: z.string().uuid(), modo: z.enum(["empate", "sempre"]).default("empate"), motivo: z.string().trim().max(300).nullish() }))
    .optional(),
  // Reestrutura: endpoint externo + prompt próprio + campos avançados.
  // 'oracle' = chamada PL/SQL direta no banco do cliente, pela credencial Oracle da base
  // (ver oracle-call.ts). GET = consulta; POST = grava (exige confirmação do usuário).
  endpoint_kind: z.enum(["base", "external", "oracle"]).default("base"),
  external_url: z.string().trim().nullish(),
  credential_id: z.string().uuid().nullish(),
  system_prompt: z.string().trim().default(""),
  body_mode: z.string().trim().nullish(),
  guard: z.string().trim().nullish(),
  cache_ttl: z.number().int().positive().nullish(),
  cache_scope: z.enum(["user", "empresa", "global"]).default("user"),
  loop: loopSchema.nullish(),
  // Escopo por painel (PO/PG/PC) + "nunca os próprios" (ex.: desligamento).
  panel_scope: panelScopeSchema,
  exclude_self: z.boolean().default(false),
  /**
   * Acesso por base: cada base onde a tool fica ATIVA, com as allowlists de
   * PORTAL e PERFIL (#4). Vazio = liberado. `undefined` = não mexe nas bases.
   */
  bases: z
    .array(
      z.object({
        id: z.string().uuid(),
        portais: z.array(z.string().trim().min(1).max(20)).default([]),
        empresas: z.array(z.string().trim().min(1).max(40)).default([]),
        perfis: z.array(z.string().trim().min(1).max(80)).default([]),
      }),
    )
    .optional(),
});
export type ToolInput = z.infer<typeof toolSchema>;

/** Guards que pedem o "sim" do usuário antes de executar. */
const GUARDS_DE_CONFIRMACAO = new Set(["confirmation", "confirmation_detalhada", "saque_confirmation"]);

/**
 * Regras do destino ORACLE, conferidas ao salvar (tela e API de gestão).
 *
 * - A chamada PL/SQL precisa ser válida (um comando só, binds nomeados).
 * - GET é consulta. Qualquer outro método GRAVA no ERP e passa a exigir confirmação:
 *   sem guard, recebe `confirmation`; com outro guard, é recusado, porque o guard é um
 *   só e trocar a confirmação por outra checagem faria a gravação rodar sem o "sim".
 *
 * Devolve a entrada ajustada (guard preenchido) ou a mensagem de erro.
 */
export function aplicarRegrasOracle(t: ToolInput): { ok: true; tool: ToolInput } | { ok: false; erro: string } {
  if (t.endpoint_kind !== "oracle") return { ok: true, tool: t };
  const c = interpretarChamada(t.path_template, t.params.map((p) => p.nome));
  if ("erro" in c) return { ok: false, erro: `Chamada Oracle: ${c.erro}` };
  if (t.method === "GET") return { ok: true, tool: t };
  const guard = t.guard?.trim() || "";
  if (!guard) return { ok: true, tool: { ...t, guard: "confirmation" } };
  if (!guard.split(/[+,]/).map((x) => x.trim()).some((x) => GUARDS_DE_CONFIRMACAO.has(x))) {
    return { ok: false, erro: `Ferramenta Oracle que grava (${t.method}) precisa de um guard de confirmação, e não "${guard}".` };
  }
  return { ok: true, tool: t };
}

/** Linha de `ai_tools` a partir da entrada validada. Endpoint externo só guarda URL/credencial quando é externo. */
export function montarLinhaTool(t: ToolInput, agora: string) {
  const externa = t.endpoint_kind === "external";
  return {
    key: t.key,
    name: t.name,
    description: t.description,
    descricao_usuario: t.descricao_usuario,
    selecionavel_no_chat: t.selecionavel_no_chat,
    method: t.method,
    path_template: t.path_template,
    auth_type: t.auth_type,
    params: t.params as unknown as Json,
    response_hint: t.response_hint?.trim() || null,
    search_terms: t.search_terms?.trim() || "",
    active: t.active,
    always_include: t.always_include,
    prioridade: t.prioridade,
    grupo_ambiguidade: t.grupo_ambiguidade?.trim() || null,
    endpoint_kind: t.endpoint_kind,
    external_url: externa ? t.external_url?.trim() || null : null,
    credential_id: externa ? t.credential_id ?? null : null,
    system_prompt: t.system_prompt ?? "",
    body_mode: t.body_mode?.trim() || null,
    guard: t.guard?.trim() || null,
    cache_ttl: t.cache_ttl ?? null,
    cache_scope: t.cache_scope,
    loop: (t.loop ?? null) as unknown as Json,
    panel_scope: (t.panel_scope ?? null) as unknown as Json,
    exclude_self: t.exclude_self,
    updated_at: agora,
  };
}

/** Linhas de `ai_base_tools` (dedup por base: a última vence; allowlists sem repetição). */
export function linhasAcessoPorBase(toolId: string, bases: NonNullable<ToolInput["bases"]>) {
  const byId = new Map(bases.map((b) => [b.id, b]));
  return [...byId.values()].map((b) => ({
    base_id: b.id,
    tool_id: toolId,
    enabled: true,
    portais: [...new Set(b.portais)],
    empresas: [...new Set(b.empresas)],
    perfis: [...new Set(b.perfis)],
  }));
}

/** Linhas de `ai_tool_modules` (dedup por módulo+submódulo; submódulo vazio = null). */
export function linhasModulos(toolId: string, modulos: NonNullable<ToolInput["modulos"]>) {
  const vistos = new Set<string>();
  const linhas: { tool_id: string; modulo: string; submodulo: string | null }[] = [];
  for (const m of modulos) {
    const sub = m.submodulo?.trim() || null;
    const chave = `${m.modulo}\u0000${sub ?? ""}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    linhas.push({ tool_id: toolId, modulo: m.modulo, submodulo: sub });
  }
  return linhas;
}

/**
 * Regras PAREADAS em que esta tool é a VENCEDORA (dedup: a última vence; nunca
 * contra si mesma). As regras em que ela PERDE pertencem à outra tool.
 */
export function linhasDesempate(toolId: string, venceDe: NonNullable<ToolInput["vence_de"]>, createdBy: string | null) {
  const alvos = venceDe.filter((r) => r.tool_id !== toolId);
  const byId = new Map(alvos.map((r) => [r.tool_id, r]));
  return [...byId.values()].map((r) => ({
    winner_tool_id: toolId,
    loser_tool_id: r.tool_id,
    modo: r.modo,
    motivo: r.motivo?.trim() || null,
    created_by: createdBy,
  }));
}
