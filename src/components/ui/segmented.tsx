"use client";

import { cn } from "@/lib/utils";

/**
 * Toggle segmentado (padrão Lumina): container com fundo rebaixado e opção
 * ativa "elevada" em branco com sombra suave. Uso: Editor|Prévia, filtros de
 * lista (Todos/Publicados/Rascunhos).
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; title?: string }[];
  className?: string;
  /** Nome do grupo para leitor de tela; sem ele, o `tablist` é anunciado mudo. */
  "aria-label"?: string;
  "aria-labelledby"?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      className={cn(
        // `max-w-full` + rolagem própria: com quatro opções ("Todos · Ativo ·
        // Convidado · Suspenso") o grupo passa de 375px e empurrava a PÁGINA
        // para os lados. É o mesmo defeito que a tabela larga do portal já
        // causou uma vez — conteúdo largo rola dentro do próprio contêiner,
        // nunca no corpo do documento.
        //
        // Rolagem e não `flex-wrap`: um grupo segmentado quebrado em duas
        // linhas deixa de parecer um controle único, que é a única coisa que
        // ele comunica.
        // Grupo de abas do APEX v2: cartão branco com borda Névoa; a opção
        // escolhida ganha o Off-white e o texto Roxo, sem sombra.
        "slim-scroll flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-border bg-surface p-[3px]",
        className,
      )}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            // `alvo-toque` (globals.css) sobe para 44px só em ponteiro grosso:
            // no mouse a densidade do controle é o que ele tem de melhor.
            "alvo-toque inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors [&_svg]:size-3.5",
            value === o.value
              ? "bg-surface-2 text-primary"
              : "text-text-muted hover:bg-surface-hover hover:text-text",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Rótulo de formulário no padrão Lumina (fonte única no Field). */
export { eyebrowLabel as luminaLabel } from "@/components/ui/field";

/** Botão tracejado "adicionar item" (listas editáveis do editor). */
export const addItemClass =
  "inline-flex items-center gap-1.5 rounded-md border border-dashed border-brand-purple-300 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-brand-purple-50 dark:border-brand-purple-700 dark:hover:bg-brand-purple-950/40";
