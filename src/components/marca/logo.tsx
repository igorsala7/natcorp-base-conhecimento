import { useId, type SVGProps } from "react";
import { cn } from "@/lib/utils";
import { H_WIDTH, MODULES, SYMBOL_BOX, WORDMARK_H } from "./logo-paths";

/**
 * A ASSINATURA NATCORP, em vetor e em linha.
 *
 * Inline e não `<img src="/brand/...">`: em produção o app roda sob o basePath
 * `/natcorp/ia`, e um caminho absoluto de `public/` quebra em silêncio. Mesmos
 * caminhos do site institucional (`logo-paths.ts`), mesmos tons.
 *
 *   · `gradient` 135° Ameixa → Roxo → Azul, o símbolo como no manual;
 *   · `white` sobre o cromo escuro (menu lateral, barra superior);
 *   · `flat` em Roxo, para fundo claro sem gradiente.
 */
export function LogoNatcorp({
  variante = "horizontal",
  tom = "gradient",
  className,
  ...rest
}: Omit<SVGProps<SVGSVGElement>, "children"> & {
  variante?: "horizontal" | "simbolo";
  tom?: "gradient" | "white" | "flat";
}) {
  const id = useId();
  const gradId = `natcorp-grad-${id.replace(/:/g, "")}`;
  const simbolo = tom === "gradient" ? `url(#${gradId})` : tom === "white" ? "#ffffff" : "#511c76";
  const palavra = tom === "white" ? "#ffffff" : tom === "flat" ? "#511c76" : "#1b1238";
  const horizontal = variante === "horizontal";

  return (
    <svg
      viewBox={horizontal ? `0 0 ${H_WIDTH} ${SYMBOL_BOX}` : `0 0 ${SYMBOL_BOX} ${SYMBOL_BOX}`}
      className={cn("block", className)}
      role="img"
      aria-label="Natcorp"
      focusable="false"
      {...rest}
    >
      {tom === "gradient" && (
        <defs>
          <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={SYMBOL_BOX} y2={SYMBOL_BOX}>
            <stop offset="0" stopColor="#9a408a" />
            <stop offset="0.5" stopColor="#511c76" />
            <stop offset="1" stopColor="#2c1a63" />
          </linearGradient>
        </defs>
      )}
      {MODULES.map((d, i) => (
        <path key={i} d={d} fill={simbolo} />
      ))}
      {horizontal && WORDMARK_H.map((d, i) => <path key={i} d={d} fill={palavra} />)}
    </svg>
  );
}
