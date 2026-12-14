import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";
import { ChartNoAxesColumn } from "lucide-react";
import { mesCorrente } from "@/lib/billing/pricing";
import { PageShell } from "@/components/ui/page-shell";
import { AbasIa, recusaIa } from "../_componentes/ia-shell";
import { lerGastos } from "../_componentes/gastos-dados";
import { Extrato } from "../_componentes/extrato";
import { ParaOndeFoi } from "../_componentes/para-onde-foi";
import { recortesDeCusto } from "../_componentes/custos";
import { dataCurta, dolar, nomeDoMes, numero, quantidade } from "../_componentes/formato";
import { Termo } from "../_componentes/termo";
import { Detalhe } from "../_componentes/detalhe";
import { FiltroGastos } from "./filtro-gastos";
import { ConfigForm } from "./config-form";
import { FaturamentoView } from "./faturamento-view";
import { ConsumoPorPessoa } from "./consumo-por-pessoa";

export const metadata: Metadata = { title: "Gastos com IA" };

type SP = { de?: string; ate?: string; cliente?: string };
const dataValida = (s: string | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

/**
 * "em outubro até hoje" ou "de 01/09 a 30/09" — o período dito como se fala.
 * O mês em curso diz "até hoje" e não a data: o período é contado em UTC, e
 * depois das 21h de Brasília a data UTC já é a de amanhã.
 */
function periodoEmPalavras(de: string, ate: string): string {
  const mesmoMes = de.slice(0, 7) === ate.slice(0, 7) && de.endsWith("-01");
  if (mesmoMes) {
    const ultimoDia = new Date(Date.UTC(Number(ate.slice(0, 4)), Number(ate.slice(5, 7)), 0)).getUTCDate();
    const fechado = Number(ate.slice(8, 10)) === ultimoDia;
    if (fechado) return `em ${nomeDoMes(de)}`;
    return ate === new Date().toISOString().slice(0, 10) ? `em ${nomeDoMes(de)} até hoje` : `em ${nomeDoMes(de)} (até ${dataCurta(ate).slice(0, 5)})`;
  }
  return `de ${dataCurta(de)} a ${dataCurta(ate)}`;
}

/**
 * GASTOS — Consumo (tokens, em Sistema) e Custos (dinheiro, em Operação)
 * viraram um relatório só, por decisão do dono (16/10/2026). Os dois contavam
 * a mesma coisa em unidades diferentes, e quem queria "quanto custou e com
 * quê" precisava atravessar duas seções do menu.
 *
 * A ordem é a das perguntas: quanto custou (extrato), onde foi o grosso
 * (barras), e só então o detalhe técnico, recolhido. Quem só acompanha para no
 * segundo bloco; quem fatura abre o terceiro.
 */
export default async function GastosPage({ searchParams }: { searchParams: Promise<SP> }) {
  const recusa = await recusaIa("ver os gastos com IA");
  if (recusa) return recusa;

  const sp = await searchParams;
  const padrao = mesCorrente();
  let de = dataValida(sp.de) ?? padrao.de;
  let ate = dataValida(sp.ate) ?? padrao.ate;
  if (de > ate) [de, ate] = [ate, de];
  const cliente = (sp.cliente ?? "").trim();

  const g = await lerGastos({ de, ate, cliente });
  const nomeDoFiltro = cliente ? g.nomeCliente(cliente.toLowerCase()) : null;
  const total = g.todas.reduce((a, l) => ({ tokens: a.tokens + l.tokens_brutos, chamadas: a.chamadas + l.chamadas }), { tokens: 0, chamadas: 0 });

  const margemWidget = g.pagoCobravel.faltam.length === 0 ? g.aCobrarUsd - g.pagoCobravel.usd : null;

  return (
    <PageShell
      abas={<AbasIa atual="gastos" />}
      titulo="Gastos com IA"
      descricao="Quanto a IA custou, quanto cobrar dos clientes e de onde veio o gasto. O detalhe completo da cobrança fica no fim da página."
    >
      <div className="space-y-6">
        <FiltroGastos de={de} ate={ate} cliente={cliente.toLowerCase()} clientes={g.clientes} />

        {g.erro ? (
          <p role="alert" className="rounded-md border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
            Não foi possível ler os gastos agora: {g.erro}. Tente de novo em alguns minutos.
          </p>
        ) : g.todas.length === 0 ? (
          <EmptyState
            icon={ChartNoAxesColumn}
            title={`Nenhum uso de IA ${periodoEmPalavras(de, ate)}${nomeDoFiltro ? ` para ${nomeDoFiltro}` : ""}.`}
            description="Escolha outro período ou outro cliente acima. O registro de uso começou em julho de 2026."
          />
        ) : (
          <>
            <Extrato
              titulo={`Quanto a IA custou ${periodoEmPalavras(de, ate)}${nomeDoFiltro ? ` para ${nomeDoFiltro}` : ""}`}
              cotacao={g.cotacao}
              faltam={g.pago.faltam}
              linhas={[
                {
                  rotulo: "O que a Natcorp pagou às empresas de IA",
                  explica: "Tudo somado: o chat dos clientes, o portal público e o trabalho interno da equipe.",
                  usd: g.pago.usd,
                  parcial: g.pago.faltam.length > 0,
                  destaque: true,
                },
                {
                  rotulo: "O que cobrar dos clientes",
                  explica: (
                    <>
                      Só o uso pelo widget entra na cobrança. Regra atual: {dolar(g.config.usdPorMtok)} por milhão de{" "}
                      <Termo termo="tokens" />.
                    </>
                  ),
                  usd: g.aCobrarUsd,
                },
                {
                  rotulo: "Sobra da cobrança",
                  explica: "O que cobrar dos clientes menos o que o widget custou. É a margem da Natcorp sobre o uso da IA.",
                  usd: margemWidget,
                  semValor: "Não dá para calcular: falta preço de modelo",
                },
                {
                  rotulo: "Uso que nenhum cliente paga",
                  explica: "Portal público de documentação (cortesia) e o uso interno da equipe e do sistema.",
                  usd: g.pagoFora.usd,
                  parcial: g.pagoFora.faltam.length > 0,
                },
              ]}
              rodape={
                <p>
                  {quantidade(total.tokens)} de <Termo termo="tokens" /> processados em {numero(total.chamadas)}{" "}
                  <Termo termo="chamada" rotulo="pedidos à IA" />.
                </p>
              }
            />

            <ParaOndeFoi recortes={recortesDeCusto(g.todas, g.nomeCliente)} />

            <Detalhe
              titulo="Detalhe da cobrança"
              resumo="As tabelas completas para conferir a fatura, baixar em planilha e ajustar a regra de cobrança."
            >
              <ConfigForm cfg={g.config} />
              <FaturamentoView
                cobravel={g.cobravel}
                naoCobravel={g.naoCobravel}
                base={g.config.base}
                usdPorMtok={g.config.usdPorMtok}
                cobrarOverhead={g.config.cobrarOverhead}
                periodo={{ de, ate }}
              />
            </Detalhe>
          </>
        )}

        <Detalhe
          titulo="Consumo por pessoa, painel ou empresa"
          resumo="Quanto texto cada pessoa ou tela do cliente processou. Em quantidade, sem valor em dinheiro."
        >
          <ConsumoPorPessoa key={`${de}:${ate}`} de={de} ate={ate} />
        </Detalhe>
      </div>
    </PageShell>
  );
}
