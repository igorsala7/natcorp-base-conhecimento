/**
 * Números da área de IA, no formato de quem lê em português.
 *
 * Dinheiro sempre com o símbolo da moeda: "US$ 6,36" e "R$ 32,10" lado a lado
 * só não confundem quando os dois dizem de onde vêm.
 */
const nf = new Intl.NumberFormat("pt-BR");

export const numero = (v: number) => nf.format(v);

export const dolar = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

export const reais = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });

/**
 * Preço de tabela por milhão — quatro casas. A diferença entre modelos mora na
 * terceira (US$ 0,150 contra US$ 0,342), e duas casas apagariam a comparação.
 */
export const dolarUnitario = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });

/**
 * Quantidade grande em palavras: "1,2 milhão", "48 mil". Para o texto corrido,
 * onde "1.234.567 tokens" é um número que ninguém lê de primeira. A tabela
 * continua com o valor exato.
 */
export function quantidade(v: number): string {
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${v >= 2_000_000_000 ? "bilhões" : "bilhão"}`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${v >= 2_000_000 ? "milhões" : "milhão"}`;
  if (v >= 10_000) return `${Math.round(v / 1000).toLocaleString("pt-BR")} mil`;
  return nf.format(v);
}

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** "outubro" a partir de "2026-10-01". */
export const nomeDoMes = (iso: string) => MESES[Number(iso.slice(5, 7)) - 1] ?? iso;

/** "16/10/2026" a partir de "2026-10-16". */
export const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
