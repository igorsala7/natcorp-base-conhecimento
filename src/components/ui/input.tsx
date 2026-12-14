import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Aparência única para TODO controle de formulário (input, select, textarea).
 * Sem isto, cada tela reinventa altura, raio e borda — é o que faz o
 * formulário parecer montado por pessoas diferentes.
 */
export const controlClass = cn(
  // Campo do APEX v2: raio 8, 14px/500 em Tinta. A borda em repouso é o Cinza
  // da marca (3,39:1), não a Névoa do APEX, que mede 1,25:1 e reprova WCAG
  // 1.4.11 no limite de um controle.
  "w-full rounded-md border border-border-strong bg-surface px-2.5 py-2 text-sm font-medium text-text",
  "placeholder:font-normal placeholder:text-text-subtle",
  "transition-[border-color,box-shadow] duration-base ease-out",
  // FOCO ROSA, como no APEX ("rosa é para o que se escolhe"; botão fica no
  // Roxo): borda Rosa + 1px de anel por cima, 2px visuais sem mudar o tamanho.
  // O anel substitui o outline e é sempre visível.
  "hover:border-fio/60 focus:border-fio focus:outline-none focus:ring-1 focus:ring-fio",
  "disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-text-muted",
  // Quem seta o atributo é o `Field`, ao receber `error` — antes NINGUÉM o
  // setava e esta linha era código morto. Token, não `rose-500`: o cru não tem
  // variante escura, e no tema escuro a borda de erro sumia.
  "aria-[invalid=true]:border-danger aria-[invalid=true]:ring-[3px] aria-[invalid=true]:ring-danger/15",
);

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        ref={ref}
        // A altura vem do padding (py-2 + text-sm ≈ 38px), como no catálogo;
        // em toque o alvo real cresce pelo espaçamento do Field.
        className={cn(controlClass, className)}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
