"use client";

import { useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import type { FatiaCusto } from "./custos";
import { dolar, quantidade } from "./formato";

export type Recorte = { key: string; rotulo: string; fatias: (FatiaCusto & { nome: string; mono?: boolean })[] };

/**
 * "PARA ONDE FOI O DINHEIRO" — barras simples, do maior para o menor.
 *
 * Barra horizontal com o nome escrito ao lado, e não pizza nem gráfico de
 * colunas: é o único formato em que o nome inteiro cabe ao lado do valor e a
 * comparação se lê sem legenda. A barra é proporcional ao maior da lista.
 *
 * Mostra os oito maiores e esconde o resto atrás de um toque: a pergunta é
 * "onde está o grosso", e a cauda de vinte clientes pequenos afoga a resposta.
 */
export function ParaOndeFoi({ recortes, titulo = "Para onde foi o dinheiro" }: { recortes: Recorte[]; titulo?: string }) {
  const [atual, setAtual] = useState(recortes[0]?.key ?? "");
  const [tudo, setTudo] = useState(false);
  const r = recortes.find((x) => x.key === atual) ?? recortes[0];
  if (!r) return null;

  // Sem nenhum preço conferido, o dinheiro é zero em todas: a barra passa a
  // medir a quantidade de texto, e o rótulo diz isso.
  const porDinheiro = r.fatias.some((f) => f.usd > 0);
  const medida = (f: FatiaCusto) => (porDinheiro ? f.usd : f.tokens);
  const maximo = Math.max(...r.fatias.map(medida), 0);
  const visiveis = tudo ? r.fatias : r.fatias.slice(0, 8);

  return (
    <section aria-labelledby="para-onde" className="rounded-xl border border-border bg-surface px-5 pb-5 pt-3.5 shadow-1">
      <div className="fio-marca -mx-5 flex flex-wrap items-center justify-between gap-3 px-5 pb-3">
        <h2 id="para-onde" className="text-base font-extrabold tracking-[-0.02em] text-text">
          {titulo}
        </h2>
        <Segmented
          aria-label="Ver o gasto por"
          value={atual}
          onChange={(v) => {
            setAtual(v);
            setTudo(false);
          }}
          options={recortes.map((x) => ({ value: x.key, label: x.rotulo }))}
        />
      </div>
      {!porDinheiro && r.fatias.length > 0 ? (
        <p className="mt-2 text-sm text-text-muted">Nenhum uso deste período tem preço conferido. As barras mostram a quantidade de texto.</p>
      ) : null}

      {r.fatias.length === 0 ? (
        <p className="mt-6 text-sm text-text-muted">Nenhum uso de IA neste período.</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {visiveis.map((f) => {
            const pct = maximo > 0 ? Math.max((medida(f) / maximo) * 100, 1.5) : 0;
            return (
              <li key={f.chave} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
                <span className={`min-w-0 truncate text-sm text-text ${f.mono ? "font-mono text-xs" : "font-medium"}`} title={f.nome}>
                  {f.nome}
                </span>
                <span className="text-right text-sm tabular-nums text-text">
                  {porDinheiro ? dolar(f.usd) : `${quantidade(f.tokens)} tokens`}
                  {porDinheiro && f.incompleto ? <span className="ml-1 text-xs text-warning">+ sem preço</span> : null}
                </span>
                <span aria-hidden="true" className="col-span-2 h-2 overflow-hidden rounded-full bg-surface-2">
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {r.fatias.length > 8 ? (
        <button
          type="button"
          onClick={() => setTudo((v) => !v)}
          className="mt-4 rounded-sm text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {tudo ? "Mostrar só os 8 maiores" : `Ver todos (${r.fatias.length})`}
        </button>
      ) : null}
    </section>
  );
}
