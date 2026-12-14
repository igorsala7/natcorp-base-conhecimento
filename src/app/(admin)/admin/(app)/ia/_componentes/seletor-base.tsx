"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Users } from "lucide-react";
import { Select } from "@/components/ui/select";
import { controlClass } from "@/components/ui/input";

/**
 * "PARA QUEM VALE ESTA CONFIGURAÇÃO?" — o padrão ou um cliente.
 *
 * Mora na URL (`?base=`), e não em `useState` como antes: a escolha vale para
 * Tarefas e para Contas, e quem troca de aba no meio do trabalho não pode
 * voltar ao padrão sem perceber. Configurar o padrão achando que configurou um
 * cliente é o erro mais caro desta área: muda a IA de todo mundo.
 */
export function SeletorBase({
  bases,
  valor,
  explicaPadrao,
  explicaCliente,
}: {
  bases: { code: string; nome: string }[];
  valor: string;
  /** O que acontece quando a escolha é o padrão. */
  explicaPadrao: string;
  /** O que acontece quando a escolha é um cliente. */
  explicaCliente: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();

  function trocar(v: string) {
    const p = new URLSearchParams(search.toString());
    if (v) p.set("base", v);
    else p.delete("base");
    const q = p.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  const escolhido = bases.find((b) => b.code === valor);

  return (
    <div
      className={
        valor
          ? "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-primary/40 bg-brand-purple-50 px-4 py-3 dark:bg-brand-purple-950/30"
          : "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-surface-2 px-4 py-3"
      }
    >
      <label htmlFor="seletor-base" className="flex items-center gap-2 text-sm font-medium text-text">
        <Users className="size-4 text-text-muted" aria-hidden="true" />
        Para quem vale
      </label>
      <Select
        id="seletor-base"
        className={`${controlClass} h-9 w-auto min-w-56`}
        value={valor}
        onChange={trocar}
        options={[
          { value: "", label: "Todos os clientes (padrão)" },
          ...bases.map((b) => ({ value: b.code, label: b.nome === b.code ? b.nome : `${b.nome} (${b.code})` })),
        ]}
      />
      <p className="min-w-0 flex-1 basis-64 text-sm text-text-muted">
        {valor ? (
          <>
            Você está mudando <strong className="font-semibold text-text">só {escolhido?.nome ?? valor}</strong>.{" "}
            {explicaCliente}
          </>
        ) : (
          explicaPadrao
        )}
      </p>
    </div>
  );
}
