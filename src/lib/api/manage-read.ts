import { separarCampos, type AuthType } from "@/lib/integrations/credentials";

/**
 * Peças PURAS das rotas de leitura da API de gestão (Fase 2). Contrato em
 * docs/api-gestao-natcorp-sistema.md: listas paginadas `{items,total,limit,offset}`
 * (limit máx. 200), erros `{error, code}` e NENHUM valor de segredo na resposta.
 */

export const LIMITE_PADRAO = 50;
export const LIMITE_MAX = 200;

export type Paginacao = { limit: number; offset: number };

/** Lê `?limit=` e `?offset=` com teto. Valor inválido vira o padrão, nunca erro. */
export function lerPaginacao(url: URL): Paginacao {
  const l = Number.parseInt(url.searchParams.get("limit") ?? "", 10);
  const o = Number.parseInt(url.searchParams.get("offset") ?? "", 10);
  return {
    limit: Number.isFinite(l) && l > 0 ? Math.min(l, LIMITE_MAX) : LIMITE_PADRAO,
    offset: Number.isFinite(o) && o > 0 ? o : 0,
  };
}

/** Intervalo inclusivo do PostgREST para a página pedida. */
export function intervalo(p: Paginacao): [number, number] {
  return [p.offset, p.offset + p.limit - 1];
}

export function pagina<T>(items: T[], total: number | null, p: Paginacao) {
  return { items, total: total ?? items.length, limit: p.limit, offset: p.offset };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function ehUuid(v: string | null | undefined): v is string {
  return !!v && UUID.test(v);
}

/**
 * Resumo de credencial para leitura: nome, tipo e a CONFIGURAÇÃO não sensível
 * (client_id, token_url, scope...). Segredo nunca sai: só `tem_segredo`.
 * Campo desconhecido no blob conta como segredo (regra de `separarCampos`).
 */
export function resumoCredencial(
  cred: { id: string; name: string; auth_type: string; active: boolean; provider: string | null; is_global: boolean },
  segredoClaro: string | null,
) {
  let config: Record<string, string> = {};
  let temSegredo = false;
  if (segredoClaro) {
    try {
      const blob = JSON.parse(segredoClaro) as Record<string, unknown>;
      const s = separarCampos(cred.auth_type as AuthType, blob);
      config = s.config;
      temSegredo = Object.keys(s.segredo).length > 0;
    } catch {
      temSegredo = true; // blob ilegível: existe algo gravado, mas não se expõe nada
    }
  }
  return {
    id: cred.id,
    nome: cred.name,
    auth_type: cred.auth_type,
    ativa: cred.active,
    provider: cred.provider,
    global: cred.is_global,
    tem_segredo: temSegredo,
    config,
  };
}
