/**
 * "ATIVOS" QUE INCLUEM AFASTADOS — o rótulo dito pelo servidor.
 *
 * QA de 16/12/2026 (turno 1): 178 pessoas na empresa, 176 ativas + 2 afastadas,
 * e a resposta disse "178 ativos". A ferramenta usa `p_situacao = A` = ativos E
 * afastados; o modelo lia o "A" como "ativos". Para o operador de RH são números
 * diferentes, e o que ele contesta primeiro.
 *
 * O envelope ganha `_situacao_considerada` com o significado exato do filtro
 * usado. Puro e sem IO.
 */
const SIGNIFICADO: Record<string, string> = {
  A: "ATIVOS E AFASTADOS juntos (não só ativos). Diga \"ativos e afastados\" ou separe os dois se o resultado permitir; nunca chame este total de \"ativos\".",
  D: "somente DESLIGADOS.",
  T: "TODOS: ativos, afastados e desligados.",
};

export function anotarRecorteSituacao<T>(
  dados: T,
  args: Record<string, unknown> | null | undefined,
  params?: { nome?: string; descricao?: string | null }[] | null,
): T {
  if (!dados || typeof dados !== "object" || Array.isArray(dados) || !args) return dados;
  const o = dados as Record<string, unknown>;
  if ("erro" in o) return dados;
  // Revisão de 16/12: só o parâmetro cujo cadastro DIZ que é situação funcional
  // (A = ativos e afastados). Em outras ferramentas "situacao" significa outra coisa.
  const k = Object.keys(args).find((x) =>
    /^p?_?situacao$/i.test(x) &&
    (params ?? []).some((p) => p.nome === x && /ativos e afastados/i.test(String(p.descricao ?? ""))));
  const v = k ? String(args[k] ?? "").trim().toUpperCase() : "";
  const sig = SIGNIFICADO[v];
  return sig ? ({ ...o, _situacao_considerada: `Filtro de situação "${v}" = ${sig}` } as T) : dados;
}
