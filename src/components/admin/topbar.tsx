import { signOut } from "@/app/(admin)/admin/(auth)/actions";
import { Button } from "@/components/ui/button";
import { SearchTrigger } from "@/components/admin/search-trigger";
import { Atividade } from "@/components/admin/atividade";
import { Breadcrumb } from "@/components/admin/breadcrumb";
import { BotaoMenuMobile } from "@/components/admin/sidebar";
import { LogoNatcorp } from "@/components/marca/logo";

/**
 * Barra superior do Admin: trilha de navegação, busca e conta.
 *
 * O `SearchTrigger` abre o command palette (Cmd/Ctrl+K) — este comentário
 * dizia, até aqui, que ele era "um placeholder visual" e que a paleta "chega na
 * Fase 3". Ela chegou há muito tempo. Comentário obsoleto em arquivo central é
 * armadilha: alguém lê, acredita, e reimplementa o que já existe.
 */
export function Topbar({ email }: { email: string }) {
  const initials =
    email
      .split("@")[0]
      ?.slice(0, 2)
      .toUpperCase() || "NA";

  return (
    // Barra escura do APEX v2 (Azul → Roxo, brilho rosa à direita). Os tokens
    // dentro dela são os do `.cromo-marca`: trilha, busca e "Sair" já saem
    // claros sobre o escuro.
    <header className="cromo-marca cromo-topo relative z-10 flex h-14 shrink-0 items-center justify-between gap-4 px-4 sm:px-5">
      {/* `min-w-0` nos dois: sem ele, um rótulo longo empurra a busca para fora
          da barra em vez de truncar. */}
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
        {/* Primeiro elemento da barra, no FLUXO. Era um `fixed left-3 top-3`
            que flutuava por cima do breadcrumb em toda tela do celular. */}
        <BotaoMenuMobile />
        {/* No celular a coluna escura vira gaveta e o logo iria junto: o
            símbolo fica na barra, como no cabeçalho do APEX. */}
        <LogoNatcorp tom="white" variante="simbolo" className="size-[22px] shrink-0 md:hidden" />
        <Breadcrumb />
        <SearchTrigger />
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <Atividade />
        <span className="hidden text-sm text-text-muted lg:inline">{email}</span>
        {/* Avatar: no cromo escuro o "primário" é o branco, com as iniciais em
            Roxo. Rosa não: é acento pontual, não identidade de pessoa. */}
        <div
          className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-fg"
          aria-hidden
        >
          {initials}
        </div>
        <form action={signOut}>
          <Button variant="ghost" size="sm" type="submit">
            Sair
          </Button>
        </form>
      </div>
    </header>
  );
}
