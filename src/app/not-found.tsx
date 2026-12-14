import Link from "next/link";
import { LogoNatcorp } from "@/components/marca/logo";

/**
 * O 404 GERAL (portal e endereços soltos).
 *
 * Sem este arquivo o Next servia a própria página padrão, que segue o tema do
 * sistema operacional: com o modo escuro removido (16/10/2026), ela era a
 * única tela preta do produto. O admin tem o seu, dentro da moldura.
 */
export default function NotFound() {
  return (
    <main className="fundo-tela flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <LogoNatcorp variante="simbolo" className="size-12" />
      <h1 className="mt-6 text-3xl font-extrabold tracking-[-0.02em] text-text">Página não encontrada</h1>
      <p className="mt-2 max-w-md text-base text-text-muted">
        O endereço pode ter mudado ou o artigo saiu do ar. Confira o link ou comece pela página inicial.
      </p>
      <Link
        href="/"
        className="mt-8 inline-flex h-10 items-center rounded-md bg-primary px-[18px] text-sm font-semibold text-primary-fg transition-colors duration-base hover:bg-primary-hover"
      >
        Ir para o início
      </Link>
    </main>
  );
}
