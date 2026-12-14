import * as React from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * O AVISO DO APEX v2 (Natcorp_Paginas.src.css, alerta de região).
 *
 * Um cartão discreto, não um bloco pintado: fundo branco, borda Névoa, raio 12,
 * e a cor de estado SÓ no quadrado do ícone (36px, raio 10). O fundo amarelo
 * cheio era a receita da máscara v1, que o cliente descartou, e ainda fazia
 * todo aviso gritar igual.
 *
 *   · `alerta`  amarelo #F5B700 com glifo #7A5300 (a tinta da marca para ele)
 *   · `erro`    vermelho com glifo branco
 *   · `info`    Roxo com glifo branco
 *   · `ok`      verde com glifo branco
 *
 * `embutido` é a faixa dentro de um cartão (fio em cima, sem borda própria):
 * cartão dentro de cartão é o que o APEX proíbe.
 */
const TONS = {
  alerta: { Icone: TriangleAlert, quadrado: "bg-alerta text-warning" },
  erro: { Icone: CircleAlert, quadrado: "bg-danger text-danger-on" },
  info: { Icone: Info, quadrado: "bg-primary text-primary-fg" },
  ok: { Icone: CircleCheck, quadrado: "bg-success text-success-on" },
} as const;

export function Aviso({
  tom = "alerta",
  titulo,
  children,
  acao,
  icone,
  embutido = false,
  compacto = false,
  className,
  ...props
}: Omit<React.HTMLAttributes<HTMLDivElement>, "title"> & {
  tom?: keyof typeof TONS;
  titulo: React.ReactNode;
  /** Link ou botão que resolve o aviso, à direita (abaixo, no celular). */
  acao?: React.ReactNode;
  icone?: LucideIcon;
  embutido?: boolean;
  compacto?: boolean;
}) {
  const { Icone: Padrao, quadrado } = TONS[tom];
  const Icone = icone ?? Padrao;
  return (
    <div
      className={cn(
        "flex flex-wrap items-start gap-x-3 gap-y-2 bg-surface text-sm",
        embutido ? "border-t border-border px-5 py-3.5" : "rounded-lg border border-border",
        !embutido && (compacto ? "p-3" : "p-4"),
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex shrink-0 items-center justify-center rounded-[10px]",
          compacto ? "size-7" : "size-9",
          quadrado,
        )}
      >
        <Icone className={compacto ? "size-3.5" : "size-[18px]"} />
      </span>
      <div className="min-w-0 flex-1 basis-56 self-center">
        <p className="font-bold text-text">{titulo}</p>
        {children ? <div className="mt-0.5 text-text-muted">{children}</div> : null}
      </div>
      {acao ? <div className="shrink-0 self-center">{acao}</div> : null}
    </div>
  );
}
