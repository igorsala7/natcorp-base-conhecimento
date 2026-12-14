import "server-only";
import { cotacaoDeHoje, type Cotacao } from "@/lib/gestao/cotacao";
import { tokensCobrados, valorUsd, type LinhaFaturamento } from "@/lib/billing/pricing";
import { getConfig, getConsumo, type Config } from "../gastos/actions";
import { lerClientes } from "./dados";
import { chaveCliente, custoConhecido, type CustoConhecido } from "./custos";

/**
 * Tudo o que Gastos e Resumo precisam para dizer quanto a IA custou.
 *
 * O filtro de cliente é feito AQUI, por igualdade, e não pela RPC: a RPC
 * filtra por "contém" (`ilike '%x%'`), então escolher "natcorp" somava
 * "natcorp-dev" junto, e a lista de clientes não teria como avisar. A consulta
 * vem inteira e o recorte é exato, sem diferenciar maiúscula ("INCOR" e
 * "incor" são o mesmo cliente no rastreio).
 */
export type Gastos = {
  config: Config;
  cotacao: Cotacao | null;
  /** Clientes que aparecem no período, para o filtro, com nome legível. */
  clientes: { code: string; nome: string }[];
  nomeCliente: (code: string) => string;
  todas: LinhaFaturamento[];
  cobravel: LinhaFaturamento[];
  naoCobravel: LinhaFaturamento[];
  /** O que a Natcorp pagou, somando todas as origens. */
  pago: CustoConhecido;
  /** Custo do uso pelo widget, o único cobrável. */
  pagoCobravel: CustoConhecido;
  /** Custo do que nenhum cliente paga: portal, admin, jobs de sistema. */
  pagoFora: CustoConhecido;
  /** Valor a faturar, pela regra de cobrança vigente. */
  aCobrarUsd: number;
  tokensACobrar: number;
  erro: string | null;
};

export async function lerGastos({ de, ate, cliente }: { de: string; ate: string; cliente: string }): Promise<Gastos> {
  const [config, consumo, cotacao, bases] = await Promise.all([
    getConfig(),
    getConsumo({ de, ate }),
    // Câmbio nunca derruba a tela: sem cotação, a tela mostra só o dólar.
    cotacaoDeHoje().catch(() => null),
    lerClientes(),
  ]);

  const nomes = new Map(bases.map((b) => [chaveCliente(b.code), b.nome]));
  const nomeCliente = (code: string) => (code === "(sem cliente)" ? "Sem cliente identificado" : (nomes.get(code) ?? code));

  const cobravelTodo = consumo.ok ? consumo.dados.cobravel : [];
  const foraTodo = consumo.ok ? consumo.dados.naoCobravel : [];

  const presentes = [...new Set([...cobravelTodo, ...foraTodo].map((l) => chaveCliente(l.cliente)))].sort((a, b) =>
    nomeCliente(a).localeCompare(nomeCliente(b), "pt-BR"),
  );
  const alvo = chaveCliente(cliente);
  const doCliente = (l: LinhaFaturamento) => !alvo || chaveCliente(l.cliente) === alvo;

  const cobravel = cobravelTodo.filter(doCliente);
  const naoCobravel = foraTodo.filter(doCliente);
  const todas = [...cobravel, ...naoCobravel];
  const tokensACobrar = tokensCobrados(cobravel, config.base, config.cobrarOverhead);

  return {
    config,
    cotacao,
    clientes: presentes.map((c) => ({ code: c, nome: nomeCliente(c) })),
    nomeCliente,
    todas,
    cobravel,
    naoCobravel,
    pago: custoConhecido(todas),
    pagoCobravel: custoConhecido(cobravel),
    pagoFora: custoConhecido(naoCobravel),
    aCobrarUsd: valorUsd(tokensACobrar, config.usdPorMtok),
    tokensACobrar,
    erro: consumo.ok ? null : consumo.error,
  };
}
