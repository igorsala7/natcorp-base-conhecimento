/**
 * QUEBRA CALCULADA SOBRE AMOSTRA.
 *
 * QA de 15/12/2026 (stefanini-dev, turnos 3 e 7): o `tool_result` veio com
 * total 354 e `_amostra` 44. O total da resposta conferia, mas o "top 10 cargos"
 * (que ninguém pediu) foi contado sobre as 44 linhas e não batia com o banco. A
 * nota da amostra (`datasets.ts`, `notaAmostra`) já dizia "NUNCA conte pela
 * amostra" e não bastou: o usuário confia na tabela inteira porque o total está
 * certo.
 *
 * A trava é do servidor. Se o turno recebeu uma AMOSTRA e não chamou nenhuma
 * ferramenta que opere sobre 100% do dataset, a resposta fica retida; no fim,
 * uma tabela ou lista de CONTAGEM POR CATEGORIA sai do texto, que fica com o
 * resto (inclusive o total) e uma frase explicando. Listagem de registros
 * (nome, matrícula) não é quebra e fica.
 *
 * Puro e sem IO.
 */

export type InfoAmostra = { id: string; total: number; amostra: number };

/** O resultado de ferramenta veio truncado em amostra? (tag de `datasets.ts`) */
export function ehResultadoAmostra(r: unknown): InfoAmostra | null {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const o = r as Record<string, unknown>;
  if (typeof o._amostra !== "number" || typeof o._total !== "number") return null;
  return { id: String(o._dataset ?? ""), total: o._total, amostra: o._amostra };
}

/** Ferramentas de dados que operam sobre TODAS as linhas do dataset. */
const AGREGADORAS = new Set([
  "agrupar", "agregar_valores", "estatisticas", "consultar_registros", "classificar_faixa",
  // Contagem no servidor (headcount do ORDS, 15/12/2026): soma TODOS os registros.
  "consultar_quantidade_colaboradores",
]);
export function ehAgregadora(tool: string): boolean {
  return AGREGADORAS.has(String(tool ?? ""));
}

// Revisão de 15/12/2026: sem `n[º°o]` (casava a palavra "no"); o teto de
// colunas abaixo é o que separa "Cargo | Qtd" de uma listagem de registros.
const RX_COL_CONTAGEM = /\b(qtd|quant\w*|total|contagem|colaboradores|pessoas|funcion\w*)\b|%|n[º°]/i;
const MAX_COLUNAS_QUEBRA = 3;
const RX_SEP = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/;
const RX_ITEM_CONTADO = /^\s*(?:[-*•]|\d+[.)])\s+[^\d|].*?\s*[—–:-]\s*\d+(?:[.,]\d+)?\s*(%|colaboradores|pessoas|funcion\w*)?\.?\s*$/i;
const RX_UNIDADE = /\d\s*(%|colaboradores|pessoas|funcion\w*)\.?\s*$/i;
const RX_TITULO = /(top\s*\d+|por (cargo|filial|setor|centro|situa|sexo|faixa|fun|departamento|empresa))/i;

/** Trechos (linhas [ini, fim]) que são quebra contada. */
function trechosDeQuebra(linhas: string[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i < linhas.length; i++) {
    if (!RX_SEP.test(linhas[i]!.trim())) continue;
    const cab = linhas[i - 1]!;
    let fim = i;
    while (fim + 1 < linhas.length && /^\s*\|.*\|\s*$/.test(linhas[fim + 1]!)) fim++;
    const colunas = cab.split("|").map((c) => c.trim()).filter(Boolean).length;
    if (fim - i >= 2 && colunas <= MAX_COLUNAS_QUEBRA && RX_COL_CONTAGEM.test(cab)) out.push([i - 1, fim]);
  }
  for (let i = 0; i < linhas.length; i++) {
    if (!RX_ITEM_CONTADO.test(linhas[i]!)) continue;
    let fim = i;
    while (fim + 1 < linhas.length && RX_ITEM_CONTADO.test(linhas[fim + 1]!)) fim++;
    // Lista "rótulo — número" só é quebra com UNIDADE em todos os itens ou com
    // título de quebra logo acima ("Top 5 cargos:"). Sem isso, "Maria — 269084"
    // (nome e matrícula) seria tomada por contagem.
    let t = i - 1;
    while (t >= 0 && !linhas[t]!.trim()) t--;
    const comTitulo = t >= 0 && RX_TITULO.test(linhas[t]!);
    const comUnidade = linhas.slice(i, fim + 1).every((l) => RX_UNIDADE.test(l));
    if (fim - i >= 2 && (comTitulo || comUnidade)) out.push([i, fim]);
    i = fim;
  }
  return out;
}

/** O texto traz uma contagem por categoria (tabela ou lista)? */
export function temQuebraContada(texto: string): boolean {
  return trechosDeQuebra(String(texto ?? "").split("\n")).length > 0;
}

/**
 * Tira do texto as quebras contadas, com o título logo acima delas ("Top 10
 * cargos:"), e explica por quê. O resto, inclusive o total, fica.
 */
export function removerQuebraSobreAmostra(texto: string, a: { total: number; amostra: number }): { texto: string; removeu: boolean } {
  const linhas = String(texto ?? "").split("\n");
  const trechos = trechosDeQuebra(linhas);
  if (!trechos.length) return { texto, removeu: false };
  const tirar = new Set<number>();
  for (const [ini, fim] of trechos) {
    for (let i = ini; i <= fim; i++) tirar.add(i);
    // O título do trecho: a linha não vazia logo acima, se for cabeçalho de quebra.
    let t = ini - 1;
    while (t >= 0 && !linhas[t]!.trim()) t--;
    if (t >= 0 && (RX_TITULO.test(linhas[t]!) || /:\**\s*$/.test(linhas[t]!))) tirar.add(t);
  }
  const resto = linhas
    .filter((_, i) => !tirar.has(i))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const nota =
    `Deixei de fora a divisão por categoria: ela seria contada sobre uma amostra de ${a.amostra} de ${a.total} ` +
    `registros e não seria exata. Se quiser essa divisão, peça e eu calculo sobre todos os registros.`;
  return { texto: `${resto}\n\n${nota}`, removeu: true };
}
