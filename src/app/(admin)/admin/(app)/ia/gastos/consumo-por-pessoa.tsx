"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Input, controlClass } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DataTable, DataHead, Th, Td, Tr, EmptyRow } from "@/components/ui/data-table";
import { PROVIDER_LABEL, PURPOSES, type ProviderKind } from "@/lib/ai/catalog";
import { getAiUsageReport, getAiUsageFacets, type AiUsageRow } from "../actions";

/**
 * CONSUMO POR PESSOA, PAINEL OU EMPRESA — em quantidade, não em dinheiro.
 *
 * Era o bloco "Consumo de IA" de Sistema › Inteligência artificial. Veio para
 * Gastos, dentro de "ver detalhes", porque responde a mesma pergunta que o
 * relatório de custos ("quem gastou?") num recorte que ele não tem: o
 * relatório de custos só separa por cliente.
 *
 * Fica em tokens porque `ai_usage_report` não cruza com a tabela de preços.
 * Mostrar dinheiro aqui exigiria inventar o número.
 */

/** Data de hoje (UTC) em `YYYY-MM-DD` para os inputs de data. */
function hojeIso(): string {
  return new Date().toISOString().slice(0, 10);
}
/** `n` dias atrás (UTC) em `YYYY-MM-DD`. */
function diasAtras(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}
const fmt = (n: number) => n.toLocaleString("pt-BR");
/** Rótulo amigável da AÇÃO (finalidade) — ex.: import_layout → "Importação — layout". */
const acaoLabel = (p: string) => PURPOSES.find((x) => x.key === p)?.label ?? p;

/** Consumo de tokens (envio/recebimento) por IA e por modelo, com período. */
type UsoTipo = "system" | "user" | "all";
/** Filtros de identidade (só no tipo "usuário"). "Painel" = p_portal. */
const CAMPOS_USO = [
  ["base", "Base"],
  ["portal", "Painel"],
  ["perfil", "Perfil"],
  ["usuario", "Usuário"],
  ["empresa", "Empresa"],
  ["matricula", "Matrícula"],
] as const;
type FiltrosUso = Record<(typeof CAMPOS_USO)[number][0], string>;

export function ConsumoPorPessoa({ de, ate }: { de: string; ate: string }) {
  // Abre no MESMO período da página: dois períodos diferentes na mesma tela
  // fariam os números de cima e de baixo parecerem contraditórios.
  const [from, setFrom] = useState(de);
  const [to, setTo] = useState(ate);
  // Padrão TODOS: o Chat/widget grava com kind="user" e as ações internas com
  // kind="system"; "sistema" escondia o Chat do relatório de faturamento. Nunca
  // omitir nenhum consumo por padrão — ver acaoLabel (fallback mostra a ação crua).
  const [tipo, setTipo] = useState<UsoTipo>("all");
  const [filtros, setFiltros] = useState<FiltrosUso>({
    base: "",
    portal: "",
    perfil: "",
    usuario: "",
    empresa: "",
    matricula: "",
  });
  const [rows, setRows] = useState<AiUsageRow[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, startLoad] = useTransition();
  // Valores já registrados, para os filtros virarem listas (digita e filtra).
  const [facetas, setFacetas] = useState<Record<string, string[]>>({});
  useEffect(() => {
    getAiUsageFacets().then((r) => {
      if (r.ok) setFacetas(r.facets);
    });
  }, []);

  // Debounce: digitar nos filtros de identidade não dispara uma consulta por tecla.
  useEffect(() => {
    const t = setTimeout(() => {
      startLoad(async () => {
        const r = await getAiUsageReport({
          from,
          to,
          kind: tipo === "all" ? null : tipo,
          ...(tipo === "user" ? filtros : {}),
        });
        if (r.ok) {
          setRows(r.rows);
          setErro(null);
        } else {
          setRows([]);
          setErro(r.error);
        }
      });
    }, 350);
    return () => clearTimeout(t);
  }, [from, to, tipo, filtros]);

  const total = useMemo(
    () =>
      (rows ?? []).reduce(
        (a, r) => ({
          input: a.input + r.input,
          output: a.output + r.output,
          calls: a.calls + r.calls,
        }),
        { input: 0, output: 0, calls: 0 },
      ),
    [rows],
  );

  // Agrega os modelos de cada provedor numa linha por IA.
  const porIA = useMemo(() => {
    const m = new Map<string, { input: number; output: number; total: number; calls: number }>();
    for (const r of rows ?? []) {
      const a = m.get(r.provider) ?? { input: 0, output: 0, total: 0, calls: 0 };
      a.input += r.input;
      a.output += r.output;
      a.total += r.total;
      a.calls += r.calls;
      m.set(r.provider, a);
    }
    return [...m.entries()].sort((x, y) => y[1].total - x[1].total);
  }, [rows]);

  // As linhas do relatório vêm por (IA, modelo, ação); aqui somam-se as ações
  // para a visão por modelo.
  const porModelo = useMemo(() => {
    const m = new Map<
      string,
      { provider: string; model: string; input: number; output: number; total: number; calls: number }
    >();
    for (const r of rows ?? []) {
      const chave = `${r.provider}\u0000${r.model}`;
      const a = m.get(chave) ?? { provider: r.provider, model: r.model, input: 0, output: 0, total: 0, calls: 0 };
      a.input += r.input;
      a.output += r.output;
      a.total += r.total;
      a.calls += r.calls;
      m.set(chave, a);
    }
    return [...m.values()].sort((x, y) => y.total - x.total);
  }, [rows]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="max-w-[60ch] text-sm text-text-muted">
          Quantidade de texto processado, por empresa, modelo e tarefa. Aqui dá para filtrar por pessoa, painel ou
          empresa do cliente. O valor em dinheiro não aparece porque este registro só guarda a quantidade.
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Select
            aria-label="Tipo de consumo"
            value={tipo}
            onChange={(v) => setTipo(v as UsoTipo)}
            className={`${controlClass} h-8 w-auto px-2 py-1 text-xs`}
          >
            <option value="all">Todos os usos</option>
            <option value="user">Só o chat das pessoas</option>
            <option value="system">Só o uso interno do sistema</option>
          </Select>
          <div className="flex overflow-hidden rounded-md border border-border">
            {[7, 30, 90].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setFrom(diasAtras(n));
                  setTo(hojeIso());
                }}
                className="border-r border-border px-2.5 py-1 text-xs text-text-muted last:border-0 hover:bg-surface-2 hover:text-text"
              >
                {n} dias
              </button>
            ))}
          </div>
          <input
            type="date"
            aria-label="De"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className={`${controlClass} h-8 w-auto px-2 py-1`}
          />
          <span className="text-text-muted">→</span>
          <input
            type="date"
            aria-label="Até"
            value={to}
            min={from}
            max={hojeIso()}
            onChange={(e) => setTo(e.target.value)}
            className={`${controlClass} h-8 w-auto px-2 py-1`}
          />
        </div>
      </div>

      {tipo === "user" && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {CAMPOS_USO.map(([campo, rotulo]) => (
            <label key={campo} className="block">
              <span className="mb-0.5 block text-xs text-text-muted">{rotulo}</span>
              <Input
                value={filtros[campo]}
                onChange={(e) => setFiltros((f) => ({ ...f, [campo]: e.target.value }))}
                placeholder="—"
                className="h-8"
                list={`uso-${campo}`}
                autoComplete="off"
              />
              <datalist id={`uso-${campo}`}>
                {(facetas[campo] ?? []).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </label>
          ))}
        </div>
      )}

      {erro && (
        <p className="rounded-md border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
          {erro}
        </p>
      )}

      {rows === null ? (
        <p className="py-8 text-center text-sm text-text-muted" role="status">Carregando…</p>
      ) : (
        <div className={`space-y-5 transition-opacity ${carregando ? "opacity-60" : ""}`}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Cartao rotulo="Texto enviado à IA" valor={fmt(total.input)} sufixo="tokens" />
            <Cartao rotulo="Texto que a IA escreveu" valor={fmt(total.output)} sufixo="tokens" />
            <Cartao rotulo="Pedidos à IA (chamadas)" valor={fmt(total.calls)} />
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold">Por empresa de IA</h3>
            <DataTable rotulo="Consumo por empresa de IA">
              <DataHead>
                <Th>Empresa</Th>
                <Th className="text-right">Envio</Th>
                <Th className="text-right">Recebimento</Th>
                <Th className="text-right">Total</Th>
                <Th className="text-right">Chamadas</Th>
              </DataHead>
              <tbody>
                {porIA.length === 0 ? (
                  <EmptyRow colSpan={5}>Sem consumo no período.</EmptyRow>
                ) : (
                  porIA.map(([prov, a]) => (
                    <Tr key={prov}>
                      <Td className="font-medium">{PROVIDER_LABEL[prov as ProviderKind] ?? prov}</Td>
                      <Td className="text-right tabular-nums">{fmt(a.input)}</Td>
                      <Td className="text-right tabular-nums">{fmt(a.output)}</Td>
                      <Td className="text-right tabular-nums">{fmt(a.total)}</Td>
                      <Td className="text-right tabular-nums">{fmt(a.calls)}</Td>
                    </Tr>
                  ))
                )}
              </tbody>
            </DataTable>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold">Por modelo</h3>
            <DataTable rotulo="Consumo por modelo">
              <DataHead>
                <Th>Empresa</Th>
                <Th>Modelo</Th>
                <Th className="text-right">Envio</Th>
                <Th className="text-right">Recebimento</Th>
                <Th className="text-right">Total</Th>
                <Th className="text-right">Chamadas</Th>
              </DataHead>
              <tbody>
                {porModelo.length === 0 ? (
                  <EmptyRow colSpan={6}>Sem consumo no período.</EmptyRow>
                ) : (
                  porModelo.map((r) => (
                    <Tr key={`${r.provider}:${r.model}`}>
                      <Td>{PROVIDER_LABEL[r.provider as ProviderKind] ?? r.provider}</Td>
                      <Td className="font-mono text-xs">{r.model}</Td>
                      <Td className="text-right tabular-nums">{fmt(r.input)}</Td>
                      <Td className="text-right tabular-nums">{fmt(r.output)}</Td>
                      <Td className="text-right tabular-nums">{fmt(r.total)}</Td>
                      <Td className="text-right tabular-nums">{fmt(r.calls)}</Td>
                    </Tr>
                  ))
                )}
              </tbody>
            </DataTable>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold">Por modelo e tarefa</h3>
            <DataTable rotulo="Consumo por modelo e tarefa">
              <DataHead>
                <Th>Empresa</Th>
                <Th>Modelo</Th>
                <Th>Tarefa</Th>
                <Th className="text-right">Envio</Th>
                <Th className="text-right">Recebimento</Th>
                <Th className="text-right">Total</Th>
                <Th className="text-right">Chamadas</Th>
              </DataHead>
              <tbody>
                {rows.length === 0 ? (
                  <EmptyRow colSpan={7}>Sem consumo no período.</EmptyRow>
                ) : (
                  rows.map((r, i) => (
                    <Tr key={`${r.provider}:${r.model}:${r.purpose}:${i}`}>
                      <Td>{PROVIDER_LABEL[r.provider as ProviderKind] ?? r.provider}</Td>
                      <Td className="font-mono text-xs">{r.model}</Td>
                      <Td>{acaoLabel(r.purpose)}</Td>
                      <Td className="text-right tabular-nums">{fmt(r.input)}</Td>
                      <Td className="text-right tabular-nums">{fmt(r.output)}</Td>
                      <Td className="text-right tabular-nums">{fmt(r.total)}</Td>
                      <Td className="text-right tabular-nums">{fmt(r.calls)}</Td>
                    </Tr>
                  ))
                )}
              </tbody>
            </DataTable>
          </div>
        </div>
      )}

      <p className="text-xs leading-relaxed text-text-muted">
        Os números são em tokens (pedacinhos de texto). O registro começou em julho de 2026; períodos anteriores
        não têm dados.
      </p>
    </div>
  );
}

/** Cartão de total no topo do consumo. */
function Cartao({ rotulo, valor, sufixo }: { rotulo: string; valor: string; sufixo?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 px-4 py-3">
      <p className="text-xs text-text-muted">{rotulo}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">
        {valor}
        {sufixo && <span className="ml-1 text-xs font-normal text-text-muted">{sufixo}</span>}
      </p>
    </div>
  );
}
