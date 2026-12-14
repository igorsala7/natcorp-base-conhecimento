import * as React from "react";
import Link from "next/link";
import { abasDaRota } from "@/lib/admin/mapa-rotas";
import { cn } from "@/lib/utils";
import { RolarAbaAtiva } from "./rolar-aba-ativa";

/**
 * A BARRA DE ABAS QUE LÊ DO MAPA.
 *
 * Existiam três jeitos de fazer aba no admin, com três comportamentos:
 *
 *   · `Tabs` (URL, teclado, `role="tablist"`) — 2 telas;
 *   · `Segmented` + `useState` (sem URL, F5 volta à primeira) — 7 telas;
 *   · abas-como-`<Link>` escritas à mão — 5 telas, cada uma com sua cópia do
 *     mesmo bloco de classes.
 *
 * As cópias à mão eram o pior dos três, não por parecerem diferentes, mas por
 * carregarem cada uma a SUA lista de abas — uma segunda verdade ao lado da que
 * o `mapa-rotas` declarava. As duas divergiram: o Cmd+K oferecia abas que a
 * barra não tinha, e a barra tinha abas que o Cmd+K não achava.
 *
 * Este componente resolve as duas coisas de uma vez: um só visual, e a lista
 * vinda de `abasDaRota()` — a mesma função que o Cmd+K chama.
 *
 * ── Quando usar este, e quando usar `Tabs` ──────────────────────────────────
 * Aqui: quando TODA aba é outra rota (Assistente › Ontologia, Conexões ›
 * Conversas, Desempenho › Acessos). Navegação de verdade, então `<Link>` de
 * verdade — abre em nova aba, aparece no histórico, funciona sem JavaScript.
 *
 * `Tabs` (o primitivo cliente): quando as abas são `?aba=` da mesma rota e os
 * dados já estão no cliente — lá a troca é instantânea e o round-trip ao
 * servidor seria desperdício. Barra MISTA (Conexões tem dez locais e três de
 * outra rota) é caso do `Tabs`: ele aceita `href` por aba e só as de fora
 * navegam.
 *
 * ── Por que Server Component ────────────────────────────────────────────────
 * A aba ativa vem de quem renderiza, não da URL lida no cliente: quem monta a
 * página já sabe em que aba está, e resolver de novo no navegador criaria uma
 * janela em que nenhuma aba está acesa.
 */
export function AbasRota({
  rota,
  atual,
  permissoes,
  spaceId,
  className,
}: {
  /** `href` canônico da rota no mapa — ex.: `/admin/assistente`. */
  rota: string;
  /** `key` da aba acesa. */
  atual: string;
  /** Conjunto de `permissoesDo()`. Aba sem permissão não é renderizada. */
  permissoes: Set<string>;
  /** Documentação em jogo, para as abas que carregam `{space}`. */
  spaceId?: string;
  className?: string;
}) {
  const abas = abasDaRota(rota, permissoes, spaceId);
  // Uma aba só não é escolha, é ruído — e zero abas não é barra nenhuma.
  if (abas.length < 2) return null;

  return (
    <nav
      aria-label="Seções da página"
      data-testid="abas"
      // No celular, uma faixa só que desliza (nove abas em três linhas
      // escondiam qual estava ativa); a partir de `md` volta a quebrar linha.
      className={cn(
        "flex items-center gap-1 overflow-x-auto border-b border-border [scrollbar-width:none] md:flex-wrap md:overflow-visible",
        className,
      )}
    >
      {abas.map((a, i) => {
        const ativa = a.key === atual;
        // Mesma regra do `Tabs`: separador quando a família muda. Sem ela, as
        // nove abas da IA seriam nove escolhas paralelas, e ali há três
        // famílias (acompanhar, configurar, avançado).
        const trocouGrupo = i > 0 && a.grupo !== abas[i - 1]!.grupo;
        return (
          <React.Fragment key={a.key}>
          {trocouGrupo && (
            <span aria-hidden="true" className="mx-2 h-4 w-px shrink-0 self-center bg-border" />
          )}
          <Link
            href={a.href}
            // `aria-current` é o que um leitor de tela usa para dizer "você está
            // aqui". Cor e peso sozinhos não comunicam isso.
            aria-current={ativa ? "page" : undefined}
            className={cn(
              "shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors duration-150 md:-mb-px",
              ativa
                ? "border-fio font-semibold text-primary"
                : "border-transparent text-text-muted hover:border-border-strong hover:text-text",
            )}
          >
            {a.rotulo}
          </Link>
          </React.Fragment>
        );
      })}
      <RolarAbaAtiva />
    </nav>
  );
}
