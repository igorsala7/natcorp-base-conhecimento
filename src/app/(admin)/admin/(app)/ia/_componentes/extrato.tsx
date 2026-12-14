import Link from "next/link";
import { Aviso } from "@/components/ui/aviso";
import { ArrowRight } from "lucide-react";
import type { Cotacao } from "@/lib/gestao/cotacao";
import type { PrecoAusente } from "@/lib/billing/pricing";
import { dataCurta, dolar, reais } from "./formato";

/**
 * O EXTRATO — o custo da IA lido como um extrato de banco.
 *
 * Uma linha por pergunta, o valor alinhado à direita, a explicação embaixo do
 * rótulo. Foi a forma escolhida em vez da grade de "cartões com número
 * grande": quem tem pouca prática com painel reconhece um extrato, e a ordem
 * de cima para baixo conta a história (quanto pagamos, quanto cobramos, o que
 * ficou de fora) em vez de quatro números soltos disputando o olho.
 */
export type LinhaExtrato = {
  rotulo: string;
  explica: React.ReactNode;
  usd: number | null;
  /** Soma parcial: mostra "pelo menos". */
  parcial?: boolean;
  /** A linha que responde a pergunta principal da tela. */
  destaque?: boolean;
  /** Texto quando `usd` é nulo. */
  semValor?: string;
};

export function Extrato({
  titulo,
  linhas,
  cotacao,
  faltam,
  rodape,
}: {
  titulo: string;
  linhas: LinhaExtrato[];
  cotacao: Cotacao | null;
  faltam: PrecoAusente[];
  rodape?: React.ReactNode;
}) {
  return (
    <section aria-labelledby="extrato-titulo" className="rounded-xl border border-border bg-surface shadow-1">
      <h2 id="extrato-titulo" className="fio-marca px-5 py-4 text-base font-extrabold tracking-[-0.02em] text-text text-balance">
        {titulo}
      </h2>
      <dl className="divide-y divide-border">
        {linhas.map((l) => (
          <div
            key={l.rotulo}
            className={
              l.destaque
                ? "flex flex-wrap items-start justify-between gap-x-6 gap-y-1 bg-brand-purple-50/60 px-5 py-4 dark:bg-brand-purple-950/25"
                : "flex flex-wrap items-start justify-between gap-x-6 gap-y-1 px-5 py-4"
            }
          >
            <dt className="min-w-0 basis-72 grow">
              <span className={l.destaque ? "text-base font-semibold text-text" : "text-sm font-semibold text-text"}>{l.rotulo}</span>
              <span className="mt-0.5 block max-w-[62ch] text-sm text-text-muted">{l.explica}</span>
            </dt>
            <dd className="ml-auto text-right">
              {l.usd == null ? (
                <span className="text-sm text-text-muted">{l.semValor ?? "Sem valor"}</span>
              ) : (
                <>
                  {/* "pelo menos" na MESMA linha do valor: lido como parte do
                      número, não como uma etiqueta empilhada em cima dele. O
                      valor de destaque sai em Roxo 800, o indicador do APEX. */}
                  <span className="block">
                    {l.parcial ? <span className="mr-1.5 text-sm font-medium text-warning">pelo menos</span> : null}
                    <span
                      className={`tabular-nums tracking-[-0.02em] ${l.destaque ? "text-2xl font-extrabold text-primary" : "text-lg font-bold text-text"}`}
                    >
                      {dolar(l.usd)}
                    </span>
                  </span>
                  {cotacao ? (
                    <span className="block text-sm tabular-nums text-text-muted">
                      cerca de {reais(l.usd * cotacao.usdBrl)}
                    </span>
                  ) : null}
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {faltam.length > 0 ? (
        <Aviso
          embutido
          titulo="O valor real é maior."
          acao={
            <Link
              href="/admin/ia/precos"
              className="inline-flex items-center gap-1 rounded-md font-semibold text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Cadastrar o preço <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          }
        >
          {faltam.length === 1 ? "Um modelo usado está sem preço conferido" : `${faltam.length} modelos usados estão sem preço conferido`}{" "}
          (<span className="font-mono text-xs">{faltam.map((f) => f.model).join(", ")}</span>), e o custo dele{faltam.length > 1 ? "s" : ""} ficou fora da soma.
        </Aviso>
      ) : null}

      <div className="space-y-1 border-t border-border px-5 py-3 text-xs text-text-muted">
        {rodape}
        {cotacao ? (
          <p>
            Valores em reais pela cotação de {dataCurta(cotacao.dia)} ({reais(cotacao.usdBrl)} por dólar)
            {cotacao.defasada ? ", a última que o sistema conseguiu buscar" : ""}. Servem só como referência: as empresas de IA cobram em dólar.
          </p>
        ) : (
          <p>Sem cotação do dólar disponível agora; os valores aparecem só em dólar.</p>
        )}
      </div>
    </section>
  );
}
