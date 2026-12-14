import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { ApiKeyCtx } from "@/lib/api/keys";
import { apiError, apiJson } from "@/lib/api/manage";
import { hashCorpo, IDEMPOTENCIA_VALIDADE_MS, lerAtor } from "@/lib/api/manage-write-rules";

/**
 * Peças de SERVIDOR das rotas de escrita da API de gestão (Fase 3): ator,
 * auditoria e Idempotency-Key. Contrato: docs/api-gestao-natcorp-sistema.md.
 */
type Db = SupabaseClient<Database>;

/** Exige o cabeçalho X-Natcorp-Ator. Devolve o ator ou a resposta de erro. */
export function exigirAtor(req: Request): { ator: string } | { error: Response } {
  const ator = lerAtor(req.headers);
  if (!ator) {
    return { error: apiError(400, "actor_missing", "Informe o cabeçalho X-Natcorp-Ator (quem aplicou a alteração).") };
  }
  return { ator };
}

/**
 * Grava no audit_log com antes/depois COMPLETOS. Na API não há usuário logado:
 * actor_id fica nulo e quem agiu vai em `after._api` (chave sk_ + ator humano).
 * Devolve false se falhou: a exclusão usa isso para NÃO apagar sem rastro (foi
 * a falta de `before` que impediu recuperar o nati_operador em 14/12).
 */
export async function auditarApi(
  db: Db,
  req: Request,
  e: {
    ctx: ApiKeyCtx;
    ator: string;
    action: string;
    entityType: string;
    entityId: string;
    spaceId?: string | null;
    before?: unknown;
    after?: unknown;
  },
): Promise<boolean> {
  const after = {
    ...((e.after && typeof e.after === "object" ? e.after : e.after === undefined ? {} : { valor: e.after }) as Record<string, unknown>),
    _api: { chave_id: e.ctx.id, chave: e.ctx.name, ator: e.ator },
  };
  const { error } = await db.from("audit_log").insert({
    actor_id: null,
    action: e.action,
    entity_type: e.entityType,
    entity_id: e.entityId,
    space_id: e.spaceId ?? null,
    before: (e.before ?? null) as Json,
    after: after as Json,
    ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    user_agent: req.headers.get("user-agent"),
  });
  if (error) console.error(`[api-gestao] auditoria falhou (${e.action} ${e.entityId}): ${error.message}`);
  return !error;
}

/**
 * Idempotency-Key: sem o cabeçalho, só executa. Com ele, a 1ª resposta (status
 * < 500) fica guardada 24 h por (chave sk_, Idempotency-Key); repetir devolve a
 * mesma resposta, e a mesma chave com outro corpo/rota é recusada (422).
 * Corrida entre duas requisições iguais: o insert usa a PK e a perdedora devolve
 * a resposta da vencedora.
 */
export async function comIdempotencia(
  db: Db,
  req: Request,
  ctx: ApiKeyCtx,
  corpo: string,
  executar: () => Promise<Response>,
): Promise<Response> {
  const chave = (req.headers.get("idempotency-key") ?? "").trim();
  if (!chave) return executar();
  if (chave.length > 200) return apiError(400, "validation", "Idempotency-Key passa de 200 caracteres.");

  const url = new URL(req.url);
  const hash = hashCorpo(req.method, url.pathname, corpo);
  const validoDesde = new Date(Date.now() - IDEMPOTENCIA_VALIDADE_MS).toISOString();

  const { data: anterior } = await db
    .from("api_idempotency")
    .select("body_hash, status, response, created_at")
    .eq("api_key_id", ctx.id)
    .eq("idem_key", chave)
    .maybeSingle();
  if (anterior && anterior.created_at >= validoDesde) {
    if (anterior.body_hash !== hash) {
      return apiError(422, "idempotency_conflict", "Esta Idempotency-Key já foi usada com outro pedido.");
    }
    return apiJson(anterior.response, anterior.status);
  }
  if (anterior) await db.from("api_idempotency").delete().eq("api_key_id", ctx.id).eq("idem_key", chave);

  const res = await executar();
  if (res.status < 500) {
    const corpoResp = await res.clone().json().catch(() => null);
    const { error } = await db.from("api_idempotency").insert({
      api_key_id: ctx.id,
      idem_key: chave,
      method: req.method,
      path: url.pathname,
      body_hash: hash,
      status: res.status,
      response: (corpoResp ?? {}) as NonNullable<Json>,
    });
    if (error?.code === "23505") {
      const { data: venc } = await db
        .from("api_idempotency")
        .select("status, response")
        .eq("api_key_id", ctx.id)
        .eq("idem_key", chave)
        .maybeSingle();
      if (venc) return apiJson(venc.response, venc.status);
    }
  }
  return res;
}

/** Erro de núcleo → status HTTP do contrato. `db_error` é 500; o resto é culpa do pedido. */
export function erroDoNucleo(code: string, error: string): Response {
  const status: Record<string, number> = {
    validation: 422,
    forbidden_space: 422,
    not_found: 404,
    duplicate: 409,
    priority_cycle: 409,
  };
  return apiError(status[code] ?? 500, code, error);
}

/** Lê o corpo como texto (para o hash da Idempotency-Key) e como JSON objeto. */
export async function lerCorpo(req: Request): Promise<{ texto: string; json: Record<string, unknown> } | { error: Response }> {
  const texto = await req.text();
  if (!texto.trim()) return { texto: "", json: {} };
  try {
    const v = JSON.parse(texto) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return { error: apiError(400, "validation", "O corpo deve ser um objeto JSON.") };
    return { texto, json: v as Record<string, unknown> };
  } catch {
    return { error: apiError(400, "validation", "JSON inválido.") };
  }
}

/** Na API a chave é global: "pode ver a documentação" = ela existe. */
export function espacoExiste(db: Db) {
  return async (sid: string) => !!(await db.from("spaces").select("id").eq("id", sid).maybeSingle()).data;
}
