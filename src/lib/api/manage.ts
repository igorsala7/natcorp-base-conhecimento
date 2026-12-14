import "server-only";
import { resolveApiKey, hasScope, type ApiKeyCtx } from "./keys";

/** Resposta JSON com CORS básico (as rotas /api/manage são server-to-server). */
export function apiJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Erro no formato do contrato: `{error, code}` (o portal decide pelo `code`). */
export function apiError(status: number, code: string, error: string): Response {
  return apiJson({ error, code }, status);
}

/**
 * Autoriza a requisição por chave de API + escopo. Retorna o contexto OU uma
 * Response de erro (401 sem chave, 403 sem escopo); a rota faz early-return.
 * O `code` foi acrescentado em 14/12 (campo novo: consumidores antigos que só
 * leem `error` continuam funcionando).
 */
export async function authorize(
  req: Request,
  scope: string,
): Promise<{ ctx: ApiKeyCtx } | { error: Response }> {
  const ctx = await resolveApiKey(req);
  if (!ctx) return { error: apiError(401, "unauthorized", "Chave de API inválida ou ausente (use Authorization: Bearer sk_...).") };
  if (!hasScope(ctx, scope)) return { error: apiError(403, "scope_missing", `A chave não tem o escopo obrigatório "${scope}".`) };
  return { ctx };
}
