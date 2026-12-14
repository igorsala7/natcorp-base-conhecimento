"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarRange } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { controlClass } from "@/components/ui/input";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Os períodos que as pessoas perguntam de fato: "quanto vai na fatura deste
 * mês", "quanto foi o mês passado". Data livre continua possível, um toque
 * adiante, para quem fecha um período diferente.
 */
function periodos(agora = new Date()) {
  const y = agora.getUTCFullYear();
  const m = agora.getUTCMonth();
  const hoje = iso(agora);
  const diasAtras = (n: number) => {
    const d = new Date(agora);
    d.setUTCDate(d.getUTCDate() - (n - 1));
    return iso(d);
  };
  return {
    mes: { rotulo: "Este mês", de: iso(new Date(Date.UTC(y, m, 1))), ate: hoje },
    passado: {
      rotulo: "Mês passado",
      de: iso(new Date(Date.UTC(y, m - 1, 1))),
      ate: iso(new Date(Date.UTC(y, m, 0))),
    },
    "7": { rotulo: "7 dias", de: diasAtras(7), ate: hoje },
    "30": { rotulo: "30 dias", de: diasAtras(30), ate: hoje },
  } as const;
}

type Chave = keyof ReturnType<typeof periodos> | "outro";

export function FiltroGastos({
  de,
  ate,
  cliente,
  clientes,
}: {
  de: string;
  ate: string;
  cliente: string;
  clientes: { code: string; nome: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const P = periodos();
  const atual = (Object.keys(P) as (keyof typeof P)[]).find((k) => P[k].de === de && P[k].ate === ate) ?? "outro";
  const [escolha, setEscolha] = useState<Chave>(atual);
  const [livre, setLivre] = useState({ de, ate });

  function ir(mudar: Record<string, string>) {
    const p = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(mudar)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    // Os recortes internos do relatório (`?aba=`) não sobrevivem a uma troca
    // de período: o novo período pode nem ter aquele cliente.
    p.delete("aba");
    const q = p.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-lg border border-border bg-surface-2 px-4 py-3">
      <div className="flex min-w-0 flex-col gap-1.5">
        <span id="rotulo-periodo" className="text-sm font-medium text-text">
          Período
        </span>
        <Segmented<Chave>
          aria-labelledby="rotulo-periodo"
          value={escolha}
          onChange={(k) => {
            setEscolha(k);
            if (k !== "outro") ir({ de: P[k].de, ate: P[k].ate });
          }}
          options={[
            ...(Object.keys(P) as (keyof typeof P)[]).map((k) => ({ value: k as Chave, label: P[k].rotulo })),
            { value: "outro", label: "Escolher datas" },
          ]}
        />
      </div>

      {escolha === "outro" ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ir({ de: livre.de, ate: livre.ate });
          }}
        >
          <label className="flex flex-col gap-1 text-sm font-medium text-text">
            De
            <input type="date" className={`${controlClass} h-9 w-auto`} value={livre.de} max={livre.ate} onChange={(e) => setLivre({ ...livre, de: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-text">
            Até
            <input type="date" className={`${controlClass} h-9 w-auto`} value={livre.ate} min={livre.de} onChange={(e) => setLivre({ ...livre, ate: e.target.value })} />
          </label>
          <Button type="submit" size="sm" variant="secondary" className="h-9">
            <CalendarRange className="size-4" aria-hidden="true" /> Ver
          </Button>
        </form>
      ) : null}

      <div className="flex min-w-56 flex-col gap-1.5">
        <label htmlFor="filtro-cliente" className="text-sm font-medium text-text">
          Cliente
        </label>
        <Select
          id="filtro-cliente"
          className={`${controlClass} h-9 w-full`}
          value={cliente}
          onChange={(v) => ir({ cliente: v })}
          options={[
            { value: "", label: "Todos os clientes" },
            ...clientes.map((c) => ({ value: c.code, label: c.nome === c.code ? c.nome : `${c.nome} (${c.code})` })),
          ]}
        />
      </div>
    </div>
  );
}
