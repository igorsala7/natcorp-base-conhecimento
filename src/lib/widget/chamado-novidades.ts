/** Retornos novos nos chamados internos: o formato que o widget recebe. Puro, sem IO. */
export type Novidades = { total: number; chamados: { num_chamado: number; assunto: string; novos: number }[] };
export const VAZIO: Novidades = { total: 0, chamados: [] };

/** Interpreta o JSON do Oracle; qualquer coisa fora do formato vira "nada novo". */
export function lerNovidades(json: unknown): Novidades {
  if (!json || typeof json !== "object") return VAZIO;
  const j = json as Record<string, unknown>;
  const total = Number(j.total);
  const lista = Array.isArray(j.chamados) ? j.chamados : [];
  const chamados = lista
    .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
    .map((c) => ({ num_chamado: Number(c.num_chamado), assunto: String(c.assunto ?? ""), novos: Number(c.novos) || 0 }))
    .filter((c) => Number.isFinite(c.num_chamado) && c.novos > 0)
    .slice(0, 10);
  return Number.isFinite(total) && total > 0 ? { total, chamados } : VAZIO;
}

