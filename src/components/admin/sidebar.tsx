"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, Menu } from "lucide-react";
import { MAPA, rotaAtiva, type Rota } from "@/lib/admin/mapa-rotas";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { LogoNatcorp } from "@/components/marca/logo";

/**
 * A BARRA — nove itens em três blocos, lidos do mapa de rotas.
 *
 * Eram 18 itens planos agrupados por ferramenta, numa barra RECOLHIDA por
 * padrão que abria no hover. O hover-para-abrir parecia economia de espaço e
 * era o contrário: cobrava um gesto em toda navegação, sumia sozinho depois de
 * um segundo, e impedia ler de relance qual documentação estava selecionada.
 * Isso é parte do "não acho nada" — não dá para procurar no que não está lá.
 *
 * Agora é EXPANDIDA por padrão e recolher é opt-in, persistido. Com nove itens
 * cabe tudo à vista, que é o ponto: para quem vive na ferramenta, o menu deve
 * ser um mapa, não uma gaveta.
 *
 * ── O que a barra não faz ───────────────────────────────────────────────────
 * Ela não decide a documentação atual. Recebe o seletor pronto como slot e o
 * exibe. Quem resolve o espaço é a PÁGINA (via `?space=` → cookie → primeiro da
 * lista), e o cookie é gravado a partir do que ela resolveu. Se o chrome virasse
 * o autor dessa escolha, abrir por link um artigo de outra documentação deixaria
 * a barra dizendo "NATCORP" enquanto o editor mostra outra coisa.
 */

/** `"1"` = recolhida. A ausência significa expandida — o novo padrão. */
const KEY = "kb.sidebarRecolhida";

/**
 * A GAVETA DO CELULAR mora aqui, mas o BOTÃO que a abre mora na topbar.
 *
 * Antes o botão era `fixed left-3 top-3` — e a topbar tem `h-14`, então ele
 * flutuava POR CIMA do breadcrumb em toda tela abaixo de 768px: o primeiro
 * elemento que responde "onde estou" ficava coberto pelo controle que abre o
 * menu. Posição fixa resolve o problema de quem a escreve e cria um para quem
 * usa, porque não participa do layout que precisa lhe dar espaço.
 *
 * Com o estado num contexto, o botão volta ao fluxo normal da topbar (que já
 * sabe alinhar seus filhos) e a gaveta continua sendo responsabilidade da
 * barra. Duas peças, um estado, nenhuma sobreposição.
 */
const MenuMobileCtx = createContext<{
  aberto: boolean;
  abrir: () => void;
  fechar: () => void;
} | null>(null);

export function MenuMobileProvider({ children }: { children: ReactNode }) {
  /**
   * O estado guarda EM QUE ROTA a gaveta foi aberta, não um booleano.
   *
   * "Navegar fecha a gaveta" é a regra — senão ela cobre a tela recém-aberta.
   * Escrita como efeito (`useEffect(() => setAberto(false), [pathname])`), ela
   * fecha um render TARDE: existe um quadro em que a rota nova já renderizou
   * com a gaveta ainda por cima. Derivando, a gaveta pertence à rota em que foi
   * aberta e deixa de estar aberta no instante em que a rota muda — sem efeito,
   * sem quadro intermediário.
   */
  const [abertaEm, setAbertaEm] = useState<string | null>(null);
  const pathname = usePathname();
  const aberto = abertaEm === pathname;

  return (
    <MenuMobileCtx.Provider
      value={{ aberto, abrir: () => setAbertaEm(pathname), fechar: () => setAbertaEm(null) }}
    >
      {children}
    </MenuMobileCtx.Provider>
  );
}

/** O gatilho da gaveta. Só existe abaixo de `md` — acima, a barra está sempre à vista. */
export function BotaoMenuMobile() {
  const ctx = useContext(MenuMobileCtx);
  if (!ctx) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={ctx.abrir}
      aria-label="Abrir menu de navegação"
      aria-expanded={ctx.aberto}
      className="-ml-1 shrink-0 md:hidden"
    >
      <Menu />
    </Button>
  );
}

export function Sidebar({
  permissoes,
  seletor,
}: {
  /** Conjunto vindo de `permissoesDo()`. Item que a pessoa nunca usa não aparece. */
  permissoes: string[];
  /** O `<SpaceSwitcher>` já montado no servidor. Encabeça a seção DOCUMENTAÇÃO. */
  seletor?: ReactNode;
}) {
  const pathname = usePathname();
  const [recolhida, setRecolhida] = useState(false);
  const mobile = useContext(MenuMobileCtx);
  const ativa = rotaAtiva(pathname);
  const pode = new Set(permissoes);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRecolhida(localStorage.getItem(KEY) === "1");
  }, []);

  function alternar() {
    setRecolhida((r) => {
      localStorage.setItem(KEY, r ? "0" : "1");
      return !r;
    });
  }

  /**
   * ESCONDER, não desabilitar.
   *
   * Um Leitor via 18 itens dos quais 11 levavam a "Sem permissão." Desabilitar
   * seria o pior dos dois mundos: o menu PARECE grande e É inútil. Para uso
   * interno e denso, tudo que aparece deve ser usável.
   *
   * O custo, que é real: ninguém pede o que não vê. A compensação é a tela de
   * recusa, que nomeia a permissão e o papel — links continuam sendo colados em
   * conversa, e é ela que impede o link recebido de virar mistério.
   */
  const secoes = MAPA.map((s) => ({ ...s, rotas: s.rotas.filter((r) => pode.has(r.permissao)) })).filter(
    (s) => s.rotas.length > 0,
  );

  /**
   * `compacta` é o estado de RECOLHIDA, e ele só existe no desktop: dentro da
   * gaveta do celular a barra ocupa a tela inteira, então recolher não
   * economiza nada e o botão "Recolher" só confundiria.
   */
  const conteudo = (compacta: boolean) => (
    <div className="flex h-full flex-col">
      {/* A ASSINATURA no topo da coluna, na altura da barra superior: as duas
          peças escuras viram um "L" contínuo, como o cromo do APEX. Recolhida,
          fica só o símbolo. */}
      <Link
        href="/admin"
        aria-label="Natcorp: ir para o painel"
        className={cn(
          "flex h-14 shrink-0 items-center border-b border-border-soft",
          compacta ? "justify-center px-2" : "gap-2.5 px-5",
        )}
      >
        <LogoNatcorp tom="white" variante={compacta ? "simbolo" : "horizontal"} className={compacta ? "h-6 w-6" : "h-[22px] w-auto"} aria-hidden="true" />
        {!compacta && (
          <span className="border-l border-border pl-2.5 text-xs font-semibold leading-tight text-text-muted">
            Base de
            <br />
            conhecimento
          </span>
        )}
      </Link>
    <nav aria-label="Navegação do admin" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 py-4">
      {secoes.map((s, i) => (
        <div key={s.titulo ?? `topo-${i}`} className={i > 0 ? "mt-5" : undefined}>
          {s.titulo &&
            (compacta ? (
              // Recolhida, o rótulo do grupo vira um traço: some o texto, fica
              // a separação, que é o que o olho usa para agrupar.
              <div className="mx-2 mb-2 border-t border-border" role="presentation" />
            ) : (
              <p className="mb-1.5 px-2.5 text-xs font-semibold text-text-subtle">{s.titulo}</p>
            ))}
          {s.titulo === "Documentação" && seletor && !compacta && <div className="mb-1.5 px-1">{seletor}</div>}
          <ul className="space-y-0.5">
            {s.rotas.map((r) => (
              <li key={r.href}>
                <ItemMenu rota={r} ativa={ativa?.href === r.href} recolhida={compacta} />
              </li>
            ))}
          </ul>
        </div>
      ))}

      {/* Só no desktop: ver o comentário de `compacta`. */}
      <Button
        variant="ghost"
        size="sm"
        onClick={alternar}
        aria-label={recolhida ? "Expandir menu" : "Recolher menu"}
        className="mt-auto hidden justify-start gap-2.5 md:inline-flex"
      >
        {recolhida ? <PanelLeftOpen /> : <PanelLeftClose />}
        {!recolhida && "Recolher"}
      </Button>
    </nav>
    </div>
  );

  return (
    <>
      {/**
       * A gaveta do celular era uma `<div>` com scrim clicável: sem
       * `role="dialog"`, sem `aria-modal`, sem Escape e sem foco preso. Quem a
       * abria pelo teclado tabulava direto para o conteúdo ATRÁS dela — numa
       * página que visualmente estava coberta — e não tinha como fechar.
       *
       * O `Sheet` já resolvia tudo isso e já era testado (`useFocoPreso`). Não
       * havia razão para uma segunda implementação; havia só o fato de que
       * escrever a `<div>` parecia mais curto do que procurar o primitivo.
       */}
      <Sheet
        open={!!mobile?.aberto}
        onClose={() => mobile?.fechar()}
        title="Navegação"
        side="left"
        size="sm"
        bodyClassName="p-0"
        className="cromo-marca cromo-lateral md:hidden"
      >
        {conteudo(false)}
      </Sheet>

      <aside
        // Dois <aside> na mesma página (esta barra e a coluna da árvore) sem
        // rótulo fazem o leitor anunciar "complementar" duas vezes, sem
        // distinguir uma da outra. Nomear é o que torna o landmark útil.
        aria-label="Menu principal"
        data-testid="menu-lateral"
        className={cn(
          // O cromo escuro do APEX v2: Azul → Roxo com o brilho rosa. A classe
          // redefine os tokens, então o seletor e os botões daqui já saem claros
          // sobre o escuro sem uma segunda versão de cada um.
          "cromo-marca cromo-lateral hidden shrink-0 transition-[width] duration-base md:block",
          recolhida ? "w-16" : "w-64",
        )}
      >
        {conteudo(recolhida)}
      </aside>
    </>
  );
}

/**
 * RECOLHIDA, O NOME NÃO PODE DEPENDER DO `title`.
 *
 * O `title` nativo não aparece no foco por teclado, não existe em toque e leva
 * cerca de um segundo de hover para surgir. Com a barra recolhida os nove itens
 * viram ícones nus, e ele era o ÚNICO rótulo — o menu inteiro ficava sem nomes
 * para quem navega por teclado.
 *
 * A correção é dupla porque os dois públicos são diferentes: `aria-label` dá o
 * nome a quem usa leitor de tela (sempre, sem hover), e o balão em CSS dá o
 * nome a quem enxerga — disparado por `focus-visible` ALÉM de `hover`, que é
 * exatamente o que o `title` não faz.
 */
function ItemMenu({ rota, ativa, recolhida }: { rota: Rota; ativa: boolean; recolhida: boolean }) {
  const Icone = rota.icone;
  return (
    <Link
      href={rota.href}
      // `aria-current` é o que um leitor de tela usa para dizer "você está aqui".
      // Cor sozinha não comunica isso — daí a barra à esquerda junto.
      aria-current={ativa ? "page" : undefined}
      aria-label={recolhida ? rota.rotulo : undefined}
      className={cn(
        // A linha do menu do APEX: recuada dos dois lados, raio 10, ícone em
        // Realce. O ativo é "vidro" (branco a 14%) com texto branco em negrito,
        // sem filete colorido na borda; `aria-current` diz o resto.
        "group relative flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-sm font-semibold transition-colors duration-150",
        ativa
          ? "bg-white/[0.14] text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08),0_6px_16px_-10px_rgb(20_8_50/0.6)]"
          : "text-white/[0.84] hover:bg-white/[0.07] hover:text-white",
      )}
    >
      {recolhida && (
        <span
          // `aria-hidden`: quem usa leitor de tela já recebeu o nome pelo
          // `aria-label` do link. Anunciar de novo seria eco.
          aria-hidden="true"
          className="superficie-clara pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-text opacity-0 shadow-2 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          {rota.rotulo}
        </span>
      )}
      {Icone && <Icone className={cn("size-4 shrink-0", ativa ? "text-white" : "text-realce")} aria-hidden="true" />}
      {!recolhida && <span className="truncate">{rota.rotulo}</span>}
    </Link>
  );
}
