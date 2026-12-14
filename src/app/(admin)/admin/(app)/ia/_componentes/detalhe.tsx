import { ChevronRight } from "lucide-react";

/**
 * O BLOCO RECOLHIDO — "ver detalhes" para o que é técnico.
 *
 * `<details>` nativo, e não um acordeão feito à mão: abre com teclado, é
 * anunciado pelo leitor de tela como expansível e funciona antes do
 * JavaScript carregar. O que fica dentro é o que só quem fatura ou depura
 * precisa: tabelas largas, regra de cobrança, filtros por pessoa.
 */
export function Detalhe({
  titulo,
  resumo,
  aberto = false,
  children,
}: {
  titulo: string;
  resumo: string;
  aberto?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={aberto} className="group rounded-xl border border-border bg-surface shadow-1">
      <summary className="flex cursor-pointer list-none items-start gap-3 rounded-lg px-5 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="mt-0.5 size-5 shrink-0 text-text-muted transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none"
          aria-hidden="true"
        />
        <span className="min-w-0">
          <span className="block text-base font-semibold text-text">{titulo}</span>
          <span className="block text-sm text-text-muted">{resumo}</span>
        </span>
      </summary>
      <div className="border-t border-border px-5 pb-5">{children}</div>
    </details>
  );
}
