"use client";

import * as React from "react";
import { CircleHelp } from "lucide-react";
import { GLOSSARIO, type TermoGlossario } from "./glossario";

/**
 * A PALAVRA SIMPLES COM O TERMO TÉCNICO AO LADO.
 *
 *   texto processado  tokens ⓘ
 *
 * O termo é um botão: um toque abre a explicação de uma frase logo abaixo,
 * Esc ou um toque fora fecha. Botão, e não `title` de passar o mouse, porque
 * `title` não existe no toque e o leitor de tela não o anuncia: a explicação
 * ficaria fora do alcance justamente de quem mais precisa dela.
 *
 * Use em título e em texto corrido, NUNCA dentro de célula de tabela: a
 * explicação abre por cima, e dentro de um contêiner que rola na horizontal
 * ela seria cortada. Na tabela, o termo vai no cabeçalho da coluna.
 */
export function Termo({
  termo,
  rotulo,
  children,
}: {
  /** Chave do glossário: a explicação vem de lá, sempre a mesma. */
  termo: TermoGlossario;
  /** Como o termo técnico aparece. Padrão: a própria chave ("tokens"). */
  rotulo?: string;
  /** A palavra do dia a dia. Sem ela, só o termo técnico vira botão. */
  children?: React.ReactNode;
}) {
  const [aberto, setAberto] = React.useState(false);
  const id = React.useId();
  const caixa = React.useRef<HTMLSpanElement>(null);

  React.useEffect(() => {
    if (!aberto) return;
    function fora(e: PointerEvent) {
      if (caixa.current && !caixa.current.contains(e.target as Node))
        setAberto(false);
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") setAberto(false);
    }
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  return (
    <span ref={caixa} className="relative inline">
      {children}
      {children ? " " : null}
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls={id}
        onClick={() => setAberto((v) => !v)}
        className="inline-flex items-center gap-0.5 rounded-sm align-baseline text-[0.8em] font-normal text-text-muted underline decoration-dotted underline-offset-[3px] transition-colors duration-150 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
      >
        {rotulo ?? termo}
        <CircleHelp className="size-[1em]" aria-hidden="true" />
        <span className="sr-only">: o que é isso?</span>
      </button>
      {/* Sempre no DOM, escondida por `hidden`: o `aria-controls` do botão
          precisa apontar para um id que existe também com a nota fechada. */}
      <span
        id={id}
        role="note"
        hidden={!aberto}
        // `hidden`/`block` pela classe também: `block` sozinho venceria o
        // atributo `hidden` e deixaria toda nota aberta.
        className={`${aberto ? "block" : "hidden"} absolute left-0 top-full z-30 mt-1.5 w-[min(18rem,80vw)] rounded-md border border-border bg-surface p-3 text-left text-sm font-normal normal-case leading-relaxed tracking-normal text-text shadow-2`}
      >
        <strong className="font-semibold">{rotulo ?? termo}:</strong>{" "}
        {GLOSSARIO[termo]}
      </span>
    </span>
  );
}
