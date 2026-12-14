"use client";

import { useMemo, useState } from "react";
import { Aviso } from "@/components/ui/aviso";
import { BadgeCheck, CircleAlert, History, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Segmented } from "@/components/ui/segmented";
import { Input, controlClass } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { useConfirm } from "@/components/ui/confirm";
import { PROVIDER_LABEL, PURPOSES, modelosDe, type ProviderKind } from "@/lib/ai/catalog";
import type { PrecoAusente } from "@/lib/billing/pricing";
import { criarPreco, editarPreco, excluirPreco, type PrecoEntrada } from "./actions";
import { Termo } from "../_componentes/termo";
import { useAcao } from "../_componentes/use-acao";
import { dataCurta, dolarUnitario } from "../_componentes/formato";

export type LinhaPreco = {
  id: string;
  provider: string;
  model: string;
  entrada: number | null;
  saida: number | null;
  cacheLeitura: number;
  cacheEscrita: number;
  /** YYYY-MM-DD. 1970-01-01 é o "desde sempre" das migrations. */
  vigenteDesde: string;
  confirmado: boolean;
  fonte: string | null;
};

const PROVEDORES = Object.keys(PROVIDER_LABEL) as ProviderKind[];
const nomeProvedor = (p: string) => PROVIDER_LABEL[p as ProviderKind] ?? p;
const hoje = () => new Date().toISOString().slice(0, 10);
const desdeSempre = (d: string) => d.startsWith("1970");
const quando = (d: string) => (desdeSempre(d) ? "Desde o início" : dataCurta(d));

/** Todos os modelos que o catálogo conhece por provedor, para sugerir no campo. */
function modelosConhecidos(kind: ProviderKind): string[] {
  const s = new Set<string>();
  for (const p of PURPOSES) for (const m of modelosDe(kind, p.key)) s.add(m);
  return [...s].sort();
}

/**
 * Os três jeitos de abrir o formulário, e por que são três.
 *
 * "Novo preço" (reajuste) é o caminho recomendado: cria uma linha com data
 * nova e preserva o passado. "Corrigir" mexe na linha existente e por isso
 * muda o custo de dias que já passaram; é para erro de digitação. Separar os
 * dois botões é o que impede um reajuste feito por engano como correção.
 */
type Modo = { tipo: "novo" } | { tipo: "reajuste"; de: LinhaPreco } | { tipo: "corrigir"; linha: LinhaPreco };

type Form = {
  provider: string;
  model: string;
  entrada: string;
  saida: string;
  cacheLeitura: string;
  cacheEscrita: string;
  vigenteDesde: string;
  confirmado: boolean;
  fonte: string;
};

const br = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));

function formDe(modo: Modo, prefill?: { provider: string; model: string }): Form {
  if (modo.tipo === "novo") {
    return {
      provider: prefill?.provider ?? "",
      model: prefill?.model ?? "",
      entrada: "",
      saida: "",
      cacheLeitura: "1",
      cacheEscrita: "1",
      vigenteDesde: hoje(),
      confirmado: false,
      fonte: "",
    };
  }
  const l = modo.tipo === "reajuste" ? modo.de : modo.linha;
  return {
    provider: l.provider,
    model: l.model,
    entrada: br(l.entrada),
    saida: br(l.saida),
    cacheLeitura: br(l.cacheLeitura),
    cacheEscrita: br(l.cacheEscrita),
    vigenteDesde: modo.tipo === "reajuste" ? hoje() : l.vigenteDesde,
    confirmado: modo.tipo === "reajuste" ? false : l.confirmado,
    fonte: modo.tipo === "reajuste" ? "" : (l.fonte ?? ""),
  };
}

export function PrecosView({
  precos,
  semPreco,
  janelaDesde,
}: {
  precos: LinhaPreco[];
  semPreco: PrecoAusente[];
  janelaDesde: string;
}) {
  const { pendente, rodar } = useAcao();
  const { confirmar } = useConfirm();
  const [modo, setModo] = useState<Modo | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [filtro, setFiltro] = useState<string>("todos");
  const [busca, setBusca] = useState("");

  function abrir(m: Modo, prefill?: { provider: string; model: string }) {
    setModo(m);
    setForm(formDe(m, prefill));
    // O formulário abre no topo: rolar até ele evita a pessoa clicar em
    // "Corrigir" na linha 40 e não ver nada acontecer.
    requestAnimationFrame(() => document.getElementById("form-preco")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  function fechar() {
    setModo(null);
    setForm(null);
  }

  /** Por modelo: a linha VIGENTE primeiro, as anteriores como histórico. */
  const porProvedor = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const hojeIso = hoje();
    const grupos = new Map<string, { model: string; atual: LinhaPreco; antigas: LinhaPreco[]; futuras: LinhaPreco[] }[]>();
    const porModelo = new Map<string, LinhaPreco[]>();
    for (const p of precos) {
      if (filtro !== "todos" && p.provider !== filtro) continue;
      if (termo && !p.model.toLowerCase().includes(termo)) continue;
      const k = `${p.provider}\u0000${p.model}`;
      (porModelo.get(k) ?? porModelo.set(k, []).get(k)!).push(p);
    }
    for (const linhas of porModelo.values()) {
      const ord = [...linhas].sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde));
      // Vigente = a mais recente que JÁ começou. Uma com data futura aparece,
      // marcada, mas não é a que está valendo: mostrar as duas iguais faria
      // alguém conferir o número errado.
      const atual = ord.find((l) => l.vigenteDesde <= hojeIso) ?? ord[ord.length - 1]!;
      const futuras = ord.filter((l) => l.vigenteDesde > hojeIso);
      const antigas = ord.filter((l) => l !== atual && !futuras.includes(l));
      const lista = grupos.get(atual.provider) ?? [];
      lista.push({ model: atual.model, atual, antigas, futuras });
      grupos.set(atual.provider, lista);
    }
    return [...grupos.entries()].sort(([a], [b]) => nomeProvedor(a).localeCompare(nomeProvedor(b)));
  }, [precos, filtro, busca]);

  function salvar() {
    if (!form || !modo) return;
    const entrada: PrecoEntrada = {
      provider: form.provider,
      model: form.model,
      input_usd_mtok: form.entrada,
      output_usd_mtok: form.saida,
      cache_read_mult: form.cacheLeitura,
      cache_write_mult: form.cacheEscrita,
      vigente_desde: form.vigenteDesde,
      confirmado: form.confirmado,
      fonte: form.fonte,
    };
    rodar(
      () => (modo.tipo === "corrigir" ? editarPreco(modo.linha.id, entrada) : criarPreco(entrada)),
      (r) => {
        if (r.ok) fechar();
      },
    );
  }

  async function excluir(l: LinhaPreco) {
    const ok = await confirmar({
      title: `Excluir o preço de ${l.model}`,
      description: `Os usos ${desdeSempre(l.vigenteDesde) ? "deste modelo" : `a partir de ${dataCurta(l.vigenteDesde)}`} passam a ser calculados pelo preço anterior. Se não houver preço anterior, ficam sem custo nos relatórios. A exclusão fica registrada na Auditoria.`,
      tone: "danger",
    });
    if (ok) rodar(() => excluirPreco(l.id));
  }

  return (
    <div className="space-y-6">
      {semPreco.length > 0 ? (
        <Aviso
          role="region"
          aria-label="Modelos sem preço"
          titulo={semPreco.length === 1 ? "Um modelo em uso está sem preço conferido" : `${semPreco.length} modelos em uso estão sem preço conferido`}
        >
          <p className="max-w-[68ch]">
            Eles foram usados desde {dataCurta(janelaDesde)}. Enquanto não tiverem preço conferido, o custo deles não entra
            nos totais da aba Gastos, e o total do mês aparece incompleto.
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {semPreco.map((s) => (
              <li key={`${s.provider}/${s.model}`}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const existente = precos.find((p) => p.provider === s.provider && p.model === s.model);
                    // Já tem linha, só falta conferir: abre a correção dela, e
                    // não um preço duplicado que estouraria a data repetida.
                    if (existente) abrir({ tipo: "corrigir", linha: existente });
                    else abrir({ tipo: "novo" }, s);
                  }}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span className="font-mono text-xs">{s.model}</span>
                  <span className="text-text-muted">({nomeProvedor(s.provider)})</span>
                </Button>
              </li>
            ))}
          </ul>
        </Aviso>
      ) : null}

      <p className="max-w-[72ch] text-sm text-text-muted">
        Os preços são em dólar <Termo termo="dolar" rotulo="US$" /> para cada 1 milhão de{" "}
        <Termo termo="tokens">pedacinhos de texto</Termo>, como nas tabelas oficiais das empresas. Para um reajuste, use{" "}
        <strong className="font-medium text-text">Novo preço</strong>: o passado continua com o valor antigo.
      </p>

      {form && modo ? (
        <FormPreco
          modo={modo}
          form={form}
          setForm={setForm}
          pendente={pendente}
          onSalvar={salvar}
          onCancelar={fechar}
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          value={filtro}
          onChange={setFiltro}
          options={[
            { value: "todos", label: "Todas as empresas" },
            ...PROVEDORES.map((k) => ({ value: k, label: PROVIDER_LABEL[k].replace(/ \(.+\)$/, "") })),
          ]}
        />
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden="true" />
          <Input
            aria-label="Procurar modelo"
            placeholder="Procurar modelo"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="pl-9"
          />
        </div>
        {!form ? (
          <Button size="sm" className="ml-auto" onClick={() => abrir({ tipo: "novo" })}>
            <Plus className="size-4" aria-hidden="true" /> Cadastrar preço
          </Button>
        ) : null}
      </div>

      {porProvedor.length === 0 ? (
        <EmptyState
          icon={Search}
          title={precos.length === 0 ? "Nenhum preço cadastrado" : "Nenhum modelo encontrado"}
          description={precos.length === 0 ? "Sem preço, o sistema conta o uso mas não calcula o custo." : "Tente outro nome ou escolha “Todas as empresas”."}
          action={
            precos.length === 0 ? (
              <Button size="sm" onClick={() => abrir({ tipo: "novo" })}>
                <Plus className="size-4" aria-hidden="true" /> Cadastrar o primeiro preço
              </Button>
            ) : undefined
          }
        />
      ) : (
        porProvedor.map(([provider, modelos]) => (
          <section key={provider} aria-labelledby={`prov-${provider}`} className="space-y-2">
            <h2 id={`prov-${provider}`} className="text-base font-semibold tracking-tight text-text">
              {nomeProvedor(provider)}{" "}
              <span className="text-sm font-normal text-text-muted">
                · {modelos.length} modelo{modelos.length > 1 ? "s" : ""}
              </span>
            </h2>
            <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-1">
              <table className="w-full min-w-[860px] border-collapse text-sm">
                <thead className="border-b border-border bg-surface-2/60">
                  <tr className="text-left text-xs font-semibold text-text-muted">
                    <th scope="col" className="px-4 py-2.5">Modelo</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Texto enviado</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Texto recebido</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Cache (leitura · gravação)</th>
                    <th scope="col" className="px-4 py-2.5">Vale desde</th>
                    <th scope="col" className="px-4 py-2.5">Conferido</th>
                    <th scope="col" className="px-4 py-2.5 text-right">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {modelos.map((m) => (
                    <LinhasDoModelo
                      key={m.model}
                      atual={m.atual}
                      antigas={m.antigas}
                      futuras={m.futuras}
                      pendente={pendente}
                      onReajuste={(l) => abrir({ tipo: "reajuste", de: l })}
                      onCorrigir={(l) => abrir({ tipo: "corrigir", linha: l })}
                      onExcluir={excluir}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function LinhasDoModelo({
  atual,
  antigas,
  futuras,
  pendente,
  onReajuste,
  onCorrigir,
  onExcluir,
}: {
  atual: LinhaPreco;
  antigas: LinhaPreco[];
  futuras: LinhaPreco[];
  pendente: boolean;
  onReajuste: (l: LinhaPreco) => void;
  onCorrigir: (l: LinhaPreco) => void;
  onExcluir: (l: LinhaPreco) => void;
}) {
  const [historico, setHistorico] = useState(false);
  return (
    <>
      {futuras.map((f) => (
        <Linha key={f.id} l={f} rotulo="Vai valer" pendente={pendente} onCorrigir={onCorrigir} onExcluir={onExcluir} secundaria />
      ))}
      <Linha
        l={atual}
        pendente={pendente}
        onCorrigir={onCorrigir}
        onExcluir={onExcluir}
        extra={
          <>
            <Button size="sm" variant="secondary" disabled={pendente} onClick={() => onReajuste(atual)}>
              <Plus className="size-3.5" aria-hidden="true" /> Novo preço
            </Button>
            {antigas.length > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                aria-expanded={historico}
                onClick={() => setHistorico((v) => !v)}
              >
                <History className="size-3.5" aria-hidden="true" />
                {historico ? "Esconder histórico" : `Histórico (${antigas.length})`}
              </Button>
            ) : null}
          </>
        }
      />
      {historico
        ? antigas.map((a) => (
            <Linha key={a.id} l={a} rotulo="Valeu" pendente={pendente} onCorrigir={onCorrigir} onExcluir={onExcluir} secundaria />
          ))
        : null}
    </>
  );
}

function Linha({
  l,
  rotulo,
  secundaria = false,
  pendente,
  onCorrigir,
  onExcluir,
  extra,
}: {
  l: LinhaPreco;
  rotulo?: string;
  secundaria?: boolean;
  pendente: boolean;
  onCorrigir: (l: LinhaPreco) => void;
  onExcluir: (l: LinhaPreco) => void;
  extra?: React.ReactNode;
}) {
  const td = "px-4 py-2.5 align-middle";
  const num = `${td} text-right tabular-nums`;
  return (
    <tr className={secundaria ? "border-b border-border/60 bg-surface-2/40 text-text-muted last:border-0" : "border-b border-border/60 last:border-0"}>
      <td className={`${td} whitespace-nowrap font-mono text-xs ${secundaria ? "pl-8" : "font-medium text-text"}`}>
        {rotulo ? <span className="mr-2 font-sans text-2xs font-semibold uppercase tracking-wide">{rotulo}</span> : null}
        {l.model}
      </td>
      <td className={num}>{l.entrada == null ? "—" : dolarUnitario(l.entrada)}</td>
      <td className={num}>{l.saida == null ? "—" : dolarUnitario(l.saida)}</td>
      <td className={num}>
        {br(l.cacheLeitura)}× · {br(l.cacheEscrita)}×
      </td>
      <td className={`${td} whitespace-nowrap`}>{quando(l.vigenteDesde)}</td>
      <td className={td}>
        {l.confirmado ? (
          <Badge tone="success" title={l.fonte ?? undefined}>
            <BadgeCheck className="size-3.5" aria-hidden="true" /> Sim
          </Badge>
        ) : (
          <Badge tone="warning">
            <CircleAlert className="size-3.5" aria-hidden="true" /> Falta conferir
          </Badge>
        )}
      </td>
      <td className={`${td} text-right`}>
        <div className="flex justify-end gap-1 whitespace-nowrap">
          {extra}
          <Button size="sm" variant="ghost" disabled={pendente} onClick={() => onCorrigir(l)} aria-label={`Corrigir o preço de ${l.model} que vale ${quando(l.vigenteDesde).toLowerCase()}`}>
            <Pencil className="size-3.5" aria-hidden="true" /> Corrigir
          </Button>
          <Button size="sm" variant="ghost" disabled={pendente} onClick={() => onExcluir(l)} aria-label={`Excluir o preço de ${l.model} que vale ${quando(l.vigenteDesde).toLowerCase()}`}>
            <Trash2 className="size-3.5 text-danger" aria-hidden="true" />
          </Button>
        </div>
      </td>
    </tr>
  );
}

function FormPreco({
  modo,
  form,
  setForm,
  pendente,
  onSalvar,
  onCancelar,
}: {
  modo: Modo;
  form: Form;
  setForm: (f: Form) => void;
  pendente: boolean;
  onSalvar: () => void;
  onCancelar: () => void;
}) {
  const sugestoes = form.provider ? modelosConhecidos(form.provider as ProviderKind) : [];
  const travado = modo.tipo !== "novo";
  const titulo =
    modo.tipo === "novo"
      ? "Cadastrar preço"
      : modo.tipo === "reajuste"
        ? `Novo preço para ${modo.de.model}`
        : `Corrigir o preço de ${modo.linha.model}`;

  return (
    <section
      id="form-preco"
      aria-labelledby="form-preco-titulo"
      className="scroll-mt-6 space-y-4 rounded-lg border border-primary/40 bg-surface p-5 shadow-1"
    >
      <div>
        <h2 id="form-preco-titulo" className="text-base font-semibold text-text">
          {titulo}
        </h2>
        {modo.tipo === "reajuste" ? (
          <p className="mt-1 text-sm text-text-muted">
            O preço de hoje continua valendo para os dias anteriores. Este novo preço vale a partir da data abaixo.
          </p>
        ) : null}
      </div>

      {modo.tipo === "corrigir" ? (
        <Aviso compacto titulo="Corrigir muda o passado.">
          O custo de todos os dias em que este preço valeu será recalculado. Use só para erro de digitação. Se o preço
          mudou, cancele e use <strong className="font-semibold text-text">Novo preço</strong>.
        </Aviso>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Empresa de IA" htmlFor="pr-prov" required>
          <Select
            id="pr-prov"
            disabled={travado}
            className={`${controlClass} h-10 w-full`}
            value={form.provider}
            onChange={(v) => setForm({ ...form, provider: v })}
            placeholder="Escolha a empresa"
            options={PROVEDORES.map((k) => ({ value: k, label: PROVIDER_LABEL[k] }))}
          />
        </Field>
        <Field label="Modelo" htmlFor="pr-modelo" required hint="O nome exato, como aparece na conta do provedor.">
          <input
            id="pr-modelo"
            list="pr-modelos"
            disabled={travado}
            className={`${controlClass} h-10 w-full font-mono text-sm`}
            value={form.model}
            onChange={(e) => setForm({ ...form, model: e.target.value })}
            placeholder="ex.: gemini-3.7-flash"
            autoComplete="off"
            spellCheck={false}
          />
          <datalist id="pr-modelos">
            {sugestoes.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </Field>
        <Field label="Preço do texto enviado à IA" htmlFor="pr-in" hint="Em US$, para cada 1 milhão de tokens de entrada.">
          <Input id="pr-in" inputMode="decimal" value={form.entrada} onChange={(e) => setForm({ ...form, entrada: e.target.value })} placeholder="0,30" />
        </Field>
        <Field label="Preço do texto que a IA escreve" htmlFor="pr-out" hint="Em US$, para cada 1 milhão de tokens de saída.">
          <Input id="pr-out" inputMode="decimal" value={form.saida} onChange={(e) => setForm({ ...form, saida: e.target.value })} placeholder="2,50" />
        </Field>
        <Field label="Vale a partir de" htmlFor="pr-data" required>
          <Input id="pr-data" type="date" value={form.vigenteDesde} onChange={(e) => setForm({ ...form, vigenteDesde: e.target.value })} />
        </Field>
        <Field label="Onde você conferiu (opcional)" htmlFor="pr-fonte" hint="O endereço da tabela oficial, ou uma nota.">
          <Input id="pr-fonte" value={form.fonte} onChange={(e) => setForm({ ...form, fonte: e.target.value })} placeholder="https://…" />
        </Field>
      </div>

      <details className="rounded-md border border-border px-4 py-3" open={form.cacheLeitura !== "1" || form.cacheEscrita !== "1"}>
        <summary className="cursor-pointer text-sm font-medium text-text marker:text-text-muted">
          Desconto do cache <span className="font-normal text-text-muted">(opcional)</span>
        </summary>
        <p className="mt-2 max-w-[68ch] text-sm text-text-muted">
          Algumas empresas cobram menos pelo texto que a IA reaproveita (<Termo termo="cache" />). Informe quanto ele custa
          em relação ao preço do texto enviado: 0,10 é um décimo do preço; 1 é o preço cheio. Na dúvida, deixe 1.
        </p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <Field label="Texto lido do cache" htmlFor="pr-cr" hint="Anthropic: 0,10.">
            <Input id="pr-cr" inputMode="decimal" value={form.cacheLeitura} onChange={(e) => setForm({ ...form, cacheLeitura: e.target.value })} />
          </Field>
          <Field label="Texto gravado no cache" htmlFor="pr-cw" hint="Anthropic: 1,25.">
            <Input id="pr-cw" inputMode="decimal" value={form.cacheEscrita} onChange={(e) => setForm({ ...form, cacheEscrita: e.target.value })} />
          </Field>
        </div>
      </details>

      <label className="flex items-start gap-2 text-sm text-text">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--color-primary)]"
          checked={form.confirmado}
          onChange={(e) => setForm({ ...form, confirmado: e.target.checked })}
        />
        <span>
          <strong className="font-medium">Conferi este preço na tabela oficial da empresa.</strong>{" "}
          <span className="text-text-muted">Sem esta marca, o custo deste modelo não entra nos totais.</span>
        </span>
      </label>

      <div className="flex flex-wrap gap-2">
        <Button disabled={pendente} onClick={onSalvar}>
          {pendente ? "Salvando…" : modo.tipo === "corrigir" ? "Salvar correção" : "Salvar preço"}
        </Button>
        <Button variant="ghost" onClick={onCancelar}>
          Cancelar
        </Button>
      </div>
    </section>
  );
}
