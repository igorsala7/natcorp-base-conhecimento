import { precosAusentes, rotuloAcao, type LinhaFaturamento, type PrecoAusente } from "@/lib/billing/pricing";
import { PROVIDER_LABEL, type ProviderKind } from "@/lib/ai/catalog";

/**
 * O CUSTO QUE SE SABE, e o que falta para ele ser o total.
 *
 * `somar()` (billing/pricing) devolve custo NULO quando qualquer linha está sem
 * preço conferido, de propósito: um "US$ 0,47" somado pela metade, lido como o
 * custo do mês, vira margem imaginária. Na tela técnica isso é certo.
 *
 * Na tela de quem só acompanha, o nulo esconde demais: um modelo pequeno sem
 * preço apagava o custo do mês inteiro (outubro/2026: 46 linhas com preço, uma
 * sem, e o total aparecia "—"). A saída honesta não é somar e calar, é somar e
 * DIZER: "pelo menos US$ X, falta o preço de tal modelo". Por isso o par.
 */
export type CustoConhecido = {
  /** Soma das linhas com preço conferido. */
  usd: number;
  /** Modelos usados sem preço conferido. Vazio = `usd` é o total de verdade. */
  faltam: PrecoAusente[];
};

export function custoConhecido(linhas: LinhaFaturamento[]): CustoConhecido {
  let usd = 0;
  for (const l of linhas) if (l.preco_confirmado && l.custo_usd != null) usd += Number(l.custo_usd);
  return { usd, faltam: precosAusentes(linhas) };
}

export type FatiaCusto = { chave: string; usd: number; incompleto: boolean; tokens: number };

/** Agrupa por uma chave e ordena do mais caro para o mais barato. */
export function fatiar(linhas: LinhaFaturamento[], chave: (l: LinhaFaturamento) => string): FatiaCusto[] {
  const m = new Map<string, FatiaCusto>();
  for (const l of linhas) {
    const k = chave(l);
    const f = m.get(k) ?? { chave: k, usd: 0, incompleto: false, tokens: 0 };
    if (l.preco_confirmado && l.custo_usd != null) f.usd += Number(l.custo_usd);
    else f.incompleto = true;
    f.tokens += Number(l.tokens_brutos);
    m.set(k, f);
  }
  return [...m.values()].sort((a, b) => b.usd - a.usd || b.tokens - a.tokens);
}

/**
 * O cliente como CHAVE de agrupamento: minúsculo e sem espaço nas pontas.
 *
 * O rastreio grava `p_base` como o sistema do cliente manda, e o mesmo cliente
 * chega como "INCOR" e "incor". Separados, ele aparece duas vezes no ranking,
 * cada metade parecendo menor do que é.
 */
export const chaveCliente = (c: string) => c.trim().toLowerCase();

/** Os quatro recortes de "para onde foi", com o nome legível de cada fatia. */
export function recortesDeCusto(linhas: LinhaFaturamento[], nomeCliente: (code: string) => string) {
  const nomear = (fatias: FatiaCusto[], nome: (k: string) => string, mono = false) =>
    fatias.map((f) => ({ ...f, nome: nome(f.chave), mono }));
  return [
    { key: "cliente", rotulo: "Cliente", fatias: nomear(fatiar(linhas, (l) => chaveCliente(l.cliente)), nomeCliente) },
    { key: "tarefa", rotulo: "Tarefa", fatias: nomear(fatiar(linhas, (l) => l.purpose), rotuloAcao) },
    { key: "modelo", rotulo: "Modelo", fatias: nomear(fatiar(linhas, (l) => l.model), (k) => k, true) },
    {
      key: "empresa",
      rotulo: "Empresa",
      fatias: nomear(fatiar(linhas, (l) => l.provider), (k) => PROVIDER_LABEL[k as ProviderKind] ?? k),
    },
  ];
}
