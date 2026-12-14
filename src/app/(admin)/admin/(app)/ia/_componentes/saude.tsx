import Link from "next/link";
import { ArrowRight, CircleCheck, CircleX, TriangleAlert } from "lucide-react";

export type ItemSaude = {
  nivel: "erro" | "atencao" | "ok";
  titulo: string;
  /** O que acontece se ninguém fizer nada, ou o que já está bem. */
  texto: string;
  href?: string;
  acao?: string;
};

const ICONE = {
  erro: { Icone: CircleX, cor: "text-danger", rotulo: "Problema" },
  atencao: { Icone: TriangleAlert, cor: "text-warning", rotulo: "Atenção" },
  ok: { Icone: CircleCheck, cor: "text-success", rotulo: "Tudo certo" },
} as const;

const ORDEM = { erro: 0, atencao: 1, ok: 2 } as const;

/**
 * "ESTÁ TUDO FUNCIONANDO?" — uma lista do que olhar, do mais grave ao que já
 * está bem.
 *
 * O ícone nunca carrega o significado sozinho: cada linha tem a palavra
 * ("Problema", "Atenção") para leitor de tela e para quem não distingue
 * vermelho de amarelo. O que está bem também aparece, em menos destaque:
 * uma lista só de problemas não diz se a checagem rodou.
 */
export function Saude({ itens }: { itens: ItemSaude[] }) {
  const ordenados = [...itens].sort((a, b) => ORDEM[a.nivel] - ORDEM[b.nivel]);
  const problemas = itens.filter((i) => i.nivel !== "ok").length;

  return (
    <section aria-labelledby="saude-titulo" className="rounded-xl border border-border bg-surface shadow-1">
      <div className="fio-marca px-5 py-4">
        <h2 id="saude-titulo" className="text-base font-extrabold tracking-[-0.02em] text-text">
          Está tudo funcionando?
        </h2>
        <p className="mt-0.5 text-sm text-text-muted">
          {itens.length === 0
            ? "Ainda não dá para saber."
            : problemas === 0
            ? "Sim. Nada precisa da sua atenção agora."
            : problemas === 1
              ? "Quase. Um ponto precisa de atenção."
              : `Quase. ${problemas} pontos precisam de atenção.`}
        </p>
      </div>
      {ordenados.length === 0 ? (
        <p className="px-5 py-4 text-sm text-text-muted">Cadastre uma conta de IA para começar.</p>
      ) : (
        <ul className="divide-y divide-border">
          {ordenados.map((i) => {
            const { Icone, cor, rotulo } = ICONE[i.nivel];
            return (
              <li key={i.titulo} className="flex gap-3 px-5 py-3.5">
                <Icone className={`mt-0.5 size-5 shrink-0 ${cor}`} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className={i.nivel === "ok" ? "text-sm text-text" : "text-sm font-semibold text-text"}>
                    <span className="sr-only">{rotulo}: </span>
                    {i.titulo}
                  </p>
                  <p className="mt-0.5 text-sm text-text-muted">{i.texto}</p>
                  {i.href && i.acao ? (
                    <Link
                      href={i.href}
                      className="mt-1.5 inline-flex items-center gap-1 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {i.acao} <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
