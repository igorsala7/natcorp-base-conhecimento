/**
 * Sanitização da saída da REESCRITA de consulta — PURA (sem `server-only`),
 * para ser testável. Devolve a consulta original se o modelo vier com algo
 * vazio/gigante/estranho.
 */
export function limparConsulta(bruto: string, original: string): string {
  let s = (bruto ?? "").trim();
  // Remove cercas de código, rótulos ("Consulta:", "Busca:") e aspas.
  s = s.replace(/^```[a-z]*\s*|\s*```$/gi, "").trim();
  s = s.replace(/^(consulta|busca|query|pergunta)\s*:\s*/i, "").trim();
  s = s.replace(/^["'“”']+|["'“”']+$/g, "").trim();
  // Uma linha só (o modelo pode devolver explicação nas linhas seguintes).
  s = s.split("\n")[0]!.trim();
  if (s.length < 2 || s.length > 300) return original;
  return preservarNumeros(s, original);
}

/**
 * 18/12/2026 (QA dos traces): em 108 de 361 reescritas (30%) um número da pergunta sumiu — "ativos na empresa 20" →
 * "quantidade de colaboradores ativos empresa"; "os 5 cargos…" perdeu o 5. O número é o filtro (empresa, matrícula,
 * quantidade, mês): sem ele a seleção de ferramenta, o RAG e a ontologia trabalham sobre outra pergunta. Os números
 * do ORIGINAL que não estão na reescrita voltam no fim, na ordem em que apareceram.
 */
export function preservarNumeros(reescrita: string, original: string): string {
  const nums = (String(original ?? "").match(/\d+(?:[.,/:-]\d+)*/g) ?? []);
  const faltam = [...new Set(nums)].filter((n) => !new RegExp(`(^|[^\\d])${n.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}([^\\d]|$)`).test(reescrita));
  return faltam.length ? `${reescrita} ${faltam.join(" ")}`.slice(0, 300) : reescrita;
}
