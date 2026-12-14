import type { ReactNode } from "react";
import { LogoNatcorp } from "@/components/marca/logo";

/**
 * Layout das telas de autenticação (login, definir senha, MFA).
 *
 * A TELA DIVIDIDA DO LOGIN DO APEX v2 (natcorp-landing/brand/apex/login):
 * o formulário à esquerda, sobre branco, e o painel da marca à direita, em
 * Azul → Roxo com os brilhos rosa. Quem entra aqui vindo do APEX reconhece a
 * porta. Abaixo de `lg` o painel some e fica só o formulário: no celular, a
 * marca não pode custar a rolagem até o campo de e-mail.
 *
 * Os losangos do painel são o próprio símbolo, desenhado em vetor e PARADO.
 * O APEX animava o painel e mediu o custo ("242 pinturas em 3 s"); aqui não
 * há o que ganhar com movimento numa tela que a pessoa atravessa.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-bg text-text lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex min-h-dvh flex-col px-6 sm:px-12">
        <header className="flex h-20 items-center">
          <LogoNatcorp className="h-7 w-auto" />
        </header>

        <main className="flex flex-1 items-center py-8">
          <div className="w-full max-w-[420px]">{children}</div>
        </main>

        <footer className="py-6 text-xs text-text-subtle">Base de conhecimento Natcorp · acesso restrito à equipe</footer>
      </div>

      <aside
        aria-hidden="true"
        className="cromo-marca relative hidden overflow-hidden bg-[radial-gradient(60%_80%_at_85%_50%,rgb(201_87_136/0.30),transparent_70%),radial-gradient(45%_60%_at_100%_100%,rgb(201_87_136/0.40),transparent_70%),linear-gradient(180deg,#2c1a63_0%,#511c76_100%)] lg:flex lg:flex-col lg:justify-between lg:p-14"
      >
        {/* A malha de pontos do painel do APEX, em CSS: um ponto branco a 9%
            a cada 22px, só para dar textura ao campo de cor. */}
        <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.09)_1px,transparent_1.2px)] bg-[length:22px_22px] [mask-image:linear-gradient(115deg,transparent_25%,black_75%)]" />
        <LogoNatcorp tom="white" variante="simbolo" className="absolute -bottom-40 -right-40 size-[34rem] opacity-[0.07]" />

        <LogoNatcorp tom="white" className="relative h-9 w-auto self-start" />
        <div className="relative max-w-lg">
          <p className="text-[clamp(2.25rem,3.6vw,3.75rem)] font-extrabold leading-[1.02] tracking-[-0.02em] text-white">
            Todo o RH.
            <br />
            <span className="text-[#f3c9da]">Um único sistema.</span>
          </p>
          <p className="mt-5 text-base font-medium text-white/80">HR Tech brasileira há mais de 35 anos.</p>
        </div>
      </aside>
    </div>
  );
}
