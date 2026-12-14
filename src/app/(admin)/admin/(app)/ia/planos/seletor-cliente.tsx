"use client";

import { usePathname, useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { Select } from "@/components/ui/select";
import { controlClass } from "@/components/ui/input";

/** Escolhe UM cliente (`?cliente=`). Sem opção "todos": plano é por contrato. */
export function SeletorCliente({
  clientes,
  valor,
}: {
  clientes: { code: string; nome: string; ativo: boolean }[];
  valor: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-surface-2 px-4 py-3">
      <label htmlFor="plano-cliente" className="flex items-center gap-2 text-sm font-medium text-text">
        <Building2 className="size-4 text-text-muted" aria-hidden="true" />
        Cliente
      </label>
      <Select
        id="plano-cliente"
        className={`${controlClass} h-9 w-auto min-w-64`}
        value={valor}
        placeholder="Escolha o cliente"
        onChange={(v) => router.replace(v ? `${pathname}?cliente=${encodeURIComponent(v)}` : pathname, { scroll: false })}
        options={clientes.map((c) => ({
          value: c.code,
          label: `${c.nome === c.code ? c.nome : `${c.nome} (${c.code})`}${c.ativo ? "" : " · inativo"}`,
        }))}
      />
    </div>
  );
}
