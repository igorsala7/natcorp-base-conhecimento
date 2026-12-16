/**
 * Cache em memória de resultados de ferramenta + filtro por NOME.
 *
 * Dados quase-estáticos (estrutura da organização, equipe do gestor, cadastro do
 * próprio usuário) não precisam bater na API a cada mensagem — `cache_ttl` na
 * ferramenta liga um cache por (base, parâmetros, identidade). E quando a IA passa
 * um `termo` (nome), o servidor filtra o resultado antes de devolver: a IA recebe
 * só os casamentos, não a lista inteira — menos tokens e mais fácil de acertar.
 */
import type { ExecResult } from "./executor";
import type { Identity } from "./params";

type Entry = { exp: number; result: ExecResult };
const cache = new Map<string, Entry>();

/**
 * Executa via cache e informa se foi HIT (útil p/ o log de execução). Só guarda
 * resultados OK (erro é transitório, não cacheia).
 */
export async function getCachedExecMeta(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<ExecResult>,
): Promise<{ result: ExecResult; cached: boolean }> {
  const hit = cache.get(key);
  // No acerto de cache NÃO devolvemos a `request` guardada: ela é a requisição do
  // turno que POPULOU o cache, com a URL, os parâmetros e o cURL daquele usuário.
  // Reaproveitá-la faria o log deste turno exibir a chamada de outra pessoa —
  // sob escopo "empresa"/"global" a chave é compartilhada de propósito. Sem ela o
  // cartão mostra só `cache`, que é a verdade: não houve requisição agora.
  if (hit && hit.exp > Date.now()) return { result: { ...hit.result, request: undefined }, cached: true };
  const result = await fetcher();
  if (result.ok) cache.set(key, { exp: Date.now() + ttlSeconds * 1000, result });
  return { result, cached: false };
}

/** Executa via cache; só guarda resultados OK (erro é transitório, não cacheia). */
export async function getCachedExec(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<ExecResult>,
): Promise<ExecResult> {
  return (await getCachedExecMeta(key, ttlSeconds, fetcher)).result;
}

/** Chave de cache: parâmetros que afetam a API (menos `termo`) + identidade que escopa. */
/**
 * Chave dos ARGS + identidade para o cache de resultado. O ESCOPO decide quais
 * campos da identidade entram — assim dados de referência são compartilhados:
 *   - "user" (padrão): por usuário (dados pessoais/por-matrícula).
 *   - "empresa": só a empresa → usuários da mesma empresa compartilham o cache.
 *   - "global": nada da identidade → todos compartilham (ex.: consulta de CEP).
 * O baseCode já vai no PREFIXO da chave (em tool-builder), então não repete aqui.
 */
export function cacheArgsKey(modelArgs: Record<string, unknown>, identity: Identity, scope?: string): string {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(modelArgs)) if (k !== "termo") rest[k] = v;
  const id =
    scope === "global"
      ? {}
      : scope === "empresa"
        ? { e: identity.cod_empresa ?? "" }
        : { u: identity.usuario ?? "", e: identity.cod_empresa ?? "", m: identity.matricula ?? "", b: identity.base ?? "" };
  return JSON.stringify({ ...rest, ...id });
}

/**
 * Remove linhas IDÊNTICAS de `data.items` (várias APIs ORDS repetem cada registro
 * muitas vezes — ex.: estrutura devolve 148 linhas para 16 empresas distintas).
 * Menos ruído e menos tokens. Só mexe se houver duplicata real (JSON igual).
 */
export function dedupItems(data: unknown): unknown {
  if (!data || typeof data !== "object") return data;
  const items = (data as { items?: unknown }).items;
  if (!Array.isArray(items)) return data;
  const seen = new Set<string>();
  const uniq = items.filter((it) => {
    const k = JSON.stringify(it);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return uniq.length === items.length ? data : { ...(data as object), items: uniq };
}

/** Minúsculas, sem acento, aparado — para casar nomes de forma tolerante. */
export function normalizar(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Filtra `data.items` pelo `termo`, casando contra qualquer campo cujo nome
 * contenha "nome" (nome_empresa, nome_filial, nome…). Sem casar nada, devolve o
 * dado ORIGINAL (não esconde a lista — a IA pode navegar ou pedir de outro jeito).
 */
/** Colunas em que um NOME dito pelo usuário pode estar. `razao_social` e
 *  `cidade_filial` entraram em 15/12/2026: sem elas, "Stefanini Data e
 *  Analytics" não achava a empresa 27, que o ORDS mostrava como "SCALA". */
const RX_COLUNA_DE_NOME = /nome|razao|sigla|cidade|fantasia|abrev/i;
const PALAVRAS_VAZIAS = new Set(["e", "de", "da", "do", "das", "dos", "la", "na", "no", "em", "a", "o", "sa", "s", "ltda"]);

/**
 * Filtra a lista pelo NOME que o usuário citou: TODAS as palavras do termo
 * precisam aparecer (em qualquer ordem) nas colunas de nome do registro.
 * Sem casamento, devolve a lista inteira — mas AVISA em `_termo_sem_casamento`,
 * para o modelo não tomar a lista completa como resultado da busca.
 */
export function filtrarPorTermo(data: unknown, termo: string, opcoes: { avisar?: boolean } = {}): unknown {
  const t = normalizar(termo);
  if (!t || !data || typeof data !== "object") return data;
  const items = (data as { items?: unknown }).items;
  if (!Array.isArray(items)) return data;
  const palavras = t.split(/[^a-z0-9]+/).filter((w) => w && !PALAVRAS_VAZIAS.has(w));
  if (!palavras.length) return data;
  const matched = items.filter((it) => {
    if (it == null || typeof it !== "object") return false;
    const texto = Object.entries(it as Record<string, unknown>)
      .filter(([k, v]) => RX_COLUNA_DE_NOME.test(k) && typeof v === "string")
      .map(([, v]) => normalizar(v as string))
      .join(" ");
    return palavras.every((w) => texto.includes(w));
  });
  if (matched.length) return { ...(data as object), items: matched };
  // Refino de uma lista que o SERVIDOR já filtrou: ela não é "a completa", e o
  // servidor pode ter casado por campo que não vem na linha. Fica como veio.
  if (opcoes.avisar === false) return data;
  return {
    ...(data as object),
    _termo_sem_casamento:
      `Nenhum registro casou com "${termo}". A lista abaixo é a COMPLETA, não o resultado da busca: ` +
      `não escolha um código por aproximação — pergunte ao usuário ou busque por outro nome.`,
  };
}

/**
 * A chamada é uma BUSCA no servidor (`nome`/`cidade` das ferramentas de
 * estrutura)? Então não passa pelo cache: o cache de 12 h foi pensado para a
 * lista completa, e uma busca vazia guardada esconderia o cadastro novo.
 */
export function buscaNoServidor(args: Record<string, unknown>): boolean {
  return ["nome", "cidade"].some((k) => typeof args[k] === "string" && (args[k] as string).trim() !== "");
}
