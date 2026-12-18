/**
 * MARCAS DO USUÁRIO NO CADASTRO DE USUÁRIOS (USUARIO_ORACLE) — 17/12/2026.
 *
 * Endpoint: GET {base_url}/chatbot/consultas/v1/sql_permissoes?p_usuario={login}
 * (PKG_IA_SQL.permissoes, igual nas 15 bases) → {"cadastrado","bloqueado","ver_salario"}.
 *
 * Duas regras que nenhuma ferramenta aplicava sozinha:
 *  - BLOQUEADO (ID_BLOQUEIO = 'S', marcado pelo sistema quando o colaborador é desligado) ou
 *    usuário inexistente: o login do APEX recusa, então a NATI também não entrega dado. Antes, o
 *    operador seguia com todas as ferramentas mesmo quando a validação falhava.
 *  - SEM PERMISSÃO DE SALÁRIO (ID_BLOQUEIO_SALARIO = 'S' ou salário por nível): o APEX esconde
 *    a COLUNA na tela, mas várias APIs devolvem o valor cru. `semSalario` limpa na porta.
 *
 * Falha da chamada (rede, base sem o endpoint) NÃO bloqueia o usuário — seria derrubar todos
 * por uma rede que piscou —, mas esconde salário: errar escondendo é recuperável, mostrar não é.
 */
import { authHeaders } from "./executor";

export type PermissoesCadastro = { cadastrado: boolean; bloqueado: boolean; verSalario: boolean };

const OK_TTL_MS = 5 * 60_000;
const ERR_TTL_MS = 30_000;
const cache = new Map<string, { valor: PermissoesCadastro | null; expira: number }>();

/** Interpreta a resposta do endpoint; qualquer coisa fora do formato vira `null` (desconhecido). */
export function lerPermissoes(json: unknown): PermissoesCadastro | null {
  if (!json || typeof json !== "object") return null;
  const j = json as Record<string, unknown>;
  const sn = (v: unknown) => (typeof v === "string" ? v.trim().toUpperCase() : "");
  if (!["S", "N"].includes(sn(j.cadastrado)) || !["S", "N"].includes(sn(j.bloqueado))) return null;
  return {
    cadastrado: sn(j.cadastrado) === "S",
    bloqueado: sn(j.bloqueado) === "S",
    verSalario: sn(j.ver_salario) === "S",
  };
}

export async function permissoesDoCadastro(
  baseUrl: string,
  credential: Parameters<typeof authHeaders>[0],
  usuario: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PermissoesCadastro | null> {
  const u = usuario.trim();
  if (!baseUrl || !u) return null;
  const k = `${baseUrl.toLowerCase()}|${u.toLowerCase()}`;
  const hit = cache.get(k);
  if (hit && hit.expira > Date.now()) return hit.valor;

  let valor: PermissoesCadastro | null = null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8_000);
  try {
    const url = new URL(`${baseUrl.replace(/\/+$/, "")}/chatbot/consultas/v1/sql_permissoes`);
    url.searchParams.set("p_usuario", u);
    const res = await fetchImpl(url.toString(), {
      headers: { Accept: "application/json", ...(await authHeaders(credential, fetchImpl)) },
      signal: ctrl.signal,
    });
    if (res.ok) valor = lerPermissoes(await res.json().catch(() => null));
  } catch {
    valor = null;
  } finally {
    clearTimeout(timer);
  }
  cache.set(k, { valor, expira: Date.now() + (valor ? OK_TTL_MS : ERR_TTL_MS) });
  return valor;
}

/** Só para testes. */
export function limparCachePermissoesCadastro(): void {
  cache.clear();
}
