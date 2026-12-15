import type { CSSProperties } from "react";
import { ArrowRight, ArrowUpRight, BookOpen, LifeBuoy, Link2, PlayCircle, type LucideIcon } from "lucide-react";
import { ICONS, iconByKey } from "@/lib/blocks/icons";
import { contraste } from "@/lib/portal/brand-color";
import type {
  CardCantos, CardCor, CardFormato, CardIcone, CardTamanho, ThemeCard,
} from "@/lib/portal/theme";

/**
 * Card com link da home, como componente PURO: o portal e a prévia da
 * Aparência desenham este mesmo arquivo, então o que se escolhe no editor é o
 * que o leitor vê.
 *
 * Toda cor sai de token (`var(--color-*)`) ou do hex que o próprio usuário
 * escolheu; o texto sobre fundo pintado é decidido por contraste, nunca por
 * gosto, para nenhuma combinação de opções produzir um card ilegível.
 */

const ICONE_LEGADO: Record<CardIcone, LucideIcon> = {
  link: Link2,
  video: PlayCircle,
  document: BookOpen,
  support: LifeBuoy,
};

/** Ícone do card: catálogo (`iconKey`) > chave antiga (`icon`); "none" = sem. */
export function iconeDoCard(c: Pick<ThemeCard, "icon" | "iconKey">): LucideIcon | null {
  if (c.iconKey === "none") return null;
  return (c.iconKey && iconByKey(c.iconKey)) || ICONE_LEGADO[c.icon];
}

const BRANCO = "var(--color-bg)";
const TINTA = "var(--color-text)";

/** Cor de base e a cor do texto que fica legível sobre ela. */
function corBase(cor: CardCor, custom: string | null): { cor: string; sobre: string; clara: boolean } {
  switch (cor) {
    case "accent":
      return { cor: "var(--color-accent)", sobre: "var(--color-accent-fg)", clara: false };
    case "contrast":
      return { cor: "var(--color-primary-hover)", sobre: BRANCO, clara: false };
    case "ink":
      return { cor: TINTA, sobre: BRANCO, clara: false };
    case "custom": {
      if (!custom) break;
      // 4,5:1 é o mínimo AA para o texto de apoio, que é pequeno.
      const clara = contraste(custom, "#ffffff") < 4.5;
      return { cor: custom, sobre: clara ? TINTA : BRANCO, clara };
    }
  }
  return { cor: "var(--color-primary)", sobre: "var(--color-primary-fg)", clara: false };
}

const CANTOS: Record<CardCantos, { card: string; icone: string; imagem: string }> = {
  square: { card: "rounded-[6px]", icone: "rounded-[4px]", imagem: "rounded-[4px]" },
  rounded: { card: "rounded-[12px]", icone: "rounded-[8px]", imagem: "rounded-[8px]" },
  round: { card: "rounded-[20px]", icone: "rounded-[12px]", imagem: "rounded-[14px]" },
};

const TAMANHO: Record<
  CardTamanho,
  { titulo: string; texto: string; caixa: string; glifo: string; respiro: string }
> = {
  sm: { titulo: "text-sm leading-snug", texto: "text-xs leading-relaxed", caixa: "size-8", glifo: "size-4", respiro: "p-3.5" },
  md: { titulo: "text-base leading-snug", texto: "text-ui leading-relaxed", caixa: "size-9", glifo: "size-[18px]", respiro: "p-4" },
  lg: { titulo: "text-lg leading-snug tracking-[-0.01em]", texto: "text-sm leading-relaxed", caixa: "size-10", glifo: "size-5", respiro: "p-5" },
  xl: { titulo: "text-2xl leading-tight tracking-[-0.02em]", texto: "text-base leading-relaxed", caixa: "size-12", glifo: "size-6", respiro: "p-6" },
};

/**
 * Formatação escolhida (negrito, itálico, sublinhado, riscado). Sublinhado e
 * riscado juntos precisam ir no MESMO `text-decoration-line`: em classes, um
 * apagaria o outro.
 */
function formato(f: CardFormato[], pesoNormal: number, pesoNegrito: number): CSSProperties {
  const linhas = [f.includes("underline") && "underline", f.includes("strike") && "line-through"].filter(Boolean);
  return {
    fontWeight: f.includes("bold") ? pesoNegrito : pesoNormal,
    fontStyle: f.includes("italic") ? "italic" : undefined,
    ...(linhas.length
      ? { textDecorationLine: linhas.join(" "), textDecorationThickness: "1.5px", textUnderlineOffset: "3px" }
      : {}),
  };
}

const RUIDO =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/** Textura em `currentColor`: serve igual no card claro e no pintado. */
function Textura({ tipo, forte }: { tipo: ThemeCard["texture"]; forte: boolean }) {
  if (tipo === "none") return null;
  const css: CSSProperties =
    tipo === "grid"
      ? {
          backgroundImage:
            "linear-gradient(currentColor 1px, transparent 1px), linear-gradient(90deg, currentColor 1px, transparent 1px)",
          backgroundSize: "28px 28px",
          opacity: forte ? 0.1 : 0.06,
        }
      : tipo === "dots"
        ? {
            backgroundImage: "radial-gradient(currentColor 1.2px, transparent 1.2px)",
            backgroundSize: "16px 16px",
            opacity: forte ? 0.16 : 0.1,
          }
        : { backgroundImage: RUIDO, opacity: forte ? 0.22 : 0.12, mixBlendMode: "overlay" };
  return <span aria-hidden className="pointer-events-none absolute inset-0" style={css} />;
}

/** Seta do link: diagonal (abre em nova aba) para site externo, reta para página da doc. */
function SetaLink({ externo, className, style }: { externo: boolean; className: string; style?: CSSProperties }) {
  const props = externo
    ? ({ "aria-label": "abre em nova aba" } as const)
    : ({ "aria-hidden": true } as const);
  return externo ? (
    <ArrowUpRight {...props} className={`${className} group-hover:-translate-y-0.5`} style={style} />
  ) : (
    <ArrowRight {...props} className={className} style={style} />
  );
}

function IconeCard({ card, className }: { card: Pick<ThemeCard, "icon" | "iconKey">; className: string }) {
  if (card.iconKey === "none") return null;
  const Icone = (card.iconKey && ICONS[card.iconKey]) || ICONE_LEGADO[card.icon];
  return <Icone aria-hidden className={className} />;
}

export function LinkCard({ card: c }: { card: ThemeCard }) {
  const temIcone = iconeDoCard(c) !== null;
  const t = TAMANHO[c.titleSize];
  const k = CANTOS[c.shape];
  const { cor, sobre, clara } = corBase(c.color, c.customColor);
  const externo = /^https?:\/\//i.test(c.url);

  const imagem = c.imageUrl;
  const fundoImagem = !!imagem && c.imagePlacement === "background";
  // Imagem "ao lado" só faz sentido com o ícone ao lado; empilhado, vai ao topo.
  const imagemLado = !!imagem && c.imagePlacement === "side" && c.layout === "row";
  const imagemTopo = !!imagem && !fundoImagem && !imagemLado;
  const pintado = fundoImagem || c.style === "solid" || c.style === "gradient";

  // Sobre foto o texto é sempre branco: o véu escurece a imagem para isso, e
  // uma cor personalizada clara no véu é trocada pela Tinta.
  const corVeu = clara ? TINTA : cor;
  const tinta = fundoImagem ? BRANCO : pintado ? sobre : TINTA;
  // Ícone, seta e ação na cor do card só quando ela aguenta 3:1 sobre o claro.
  const destaque = pintado ? tinta : clara ? TINTA : cor;

  const fundo: CSSProperties = fundoImagem
    ? {
        backgroundColor: TINTA,
        backgroundImage: `linear-gradient(160deg, color-mix(in oklab, ${corVeu} 70%, transparent), color-mix(in oklab, ${TINTA} 88%, transparent)), url(${imagem})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }
    : c.style === "solid"
      ? { backgroundColor: cor }
      : c.style === "gradient"
        ? {
            backgroundColor: cor,
            // Degradê para o lado que mantém o contraste do texto escolhido.
            backgroundImage: `linear-gradient(135deg, ${cor}, color-mix(in oklab, ${cor} 58%, ${clara ? BRANCO : TINTA}))`,
          }
        : c.style === "soft"
          ? {
              backgroundColor: `color-mix(in oklab, ${cor} 8%, var(--color-surface))`,
              borderColor: `color-mix(in oklab, ${cor} 20%, var(--color-surface))`,
            }
          : { backgroundColor: "var(--color-surface)" };

  const caixaIcone: CSSProperties = pintado
    ? { backgroundColor: `color-mix(in srgb, ${tinta} 16%, transparent)`, color: tinta }
    : {
        backgroundColor: c.style === "soft" ? "var(--color-surface)" : `color-mix(in oklab, ${cor} 10%, var(--color-surface))`,
        color: destaque,
      };
  const selo: CSSProperties = pintado
    ? { backgroundColor: `color-mix(in srgb, ${tinta} 18%, transparent)`, color: tinta }
    : { backgroundColor: `color-mix(in oklab, ${cor} 12%, var(--color-surface))`, color: destaque };
  const textoApoio = pintado ? `color-mix(in srgb, ${tinta} 84%, transparent)` : "var(--color-text-muted)";

  const centro = c.layout === "center";
  const empilhado = c.layout !== "row";

  const icone = temIcone && (
    <span className={`flex shrink-0 items-center justify-center ${t.caixa} ${k.icone}`} style={caixaIcone}>
      <IconeCard card={c} className={t.glifo} />
    </span>
  );
  const setaSolta = !c.cta && (
    <SetaLink
      externo={externo}
      className="size-4 shrink-0 transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transform-none"
      style={{ color: destaque }}
    />
  );
  const titulo = (
    <span className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${centro ? "justify-center" : ""}`}>
      <span className={t.titulo} style={formato(c.titleFormat, 600, 800)}>
        {c.title}
      </span>
      {c.badge && (
        <span className="rounded-full px-2 py-0.5 text-2xs font-semibold leading-4" style={selo}>
          {c.badge}
        </span>
      )}
      {/* Centralizado e sem ação: a seta acompanha o título. */}
      {centro && setaSolta}
    </span>
  );
  const conteudo = (
    <span className={`min-w-0 flex-1 ${centro ? "text-center" : ""}`}>
      {titulo}
      {c.text && (
        <span className={`mt-1 block ${t.texto}`} style={{ color: textoApoio, ...formato(c.textFormat, 400, 600) }}>
          {c.text}
        </span>
      )}
      {c.cta && (
        <span
          className={`mt-3 inline-flex items-center gap-1.5 text-ui font-semibold ${centro ? "justify-center" : ""}`}
          style={{ color: destaque }}
        >
          {c.cta}
          <SetaLink
            externo={externo}
            className="size-4 transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transform-none"
          />
        </span>
      )}
    </span>
  );

  return (
    <a
      href={c.url}
      {...(externo ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={[
        "group relative isolate flex h-full overflow-hidden border no-underline",
        pintado ? "border-transparent" : "border-border",
        imagemLado ? "flex-row" : "flex-col",
        k.card,
        "transition-[transform,box-shadow,border-color] duration-200 ease-out hover:shadow-2 motion-safe:hover:-translate-y-px",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]",
      ].join(" ")}
      style={{ ...fundo, color: tinta }}
    >
      <Textura tipo={c.texture} forte={pintado} />
      {(imagemTopo || imagemLado) && (
        <span
          className={
            imagemLado
              ? "relative w-28 shrink-0 self-stretch overflow-hidden sm:w-40"
              : `relative block w-full overflow-hidden ${c.width === "full" ? "aspect-[21/9]" : "aspect-[16/9]"}`
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imagem!}
            alt=""
            loading="lazy"
            className="absolute inset-0 size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transform-none"
          />
        </span>
      )}
      <span
        className={[
          "relative flex flex-1",
          t.respiro,
          empilhado ? "flex-col gap-3" : "items-start gap-3.5",
          centro ? "items-center" : "",
        ].join(" ")}
      >
        {empilhado ? (
          <>
            {(icone || (!centro && setaSolta)) && (
              <span className={`flex w-full items-start ${centro ? "justify-center" : "justify-between"}`}>
                {icone}
                {!centro && setaSolta}
              </span>
            )}
            {conteudo}
          </>
        ) : (
          <>
            {icone && <span className="mt-0.5">{icone}</span>}
            {conteudo}
            {setaSolta && <span className="mt-1">{setaSolta}</span>}
          </>
        )}
      </span>
    </a>
  );
}

/** Um grupo de cards (os que dividem a mesma posição), em grade de 2 colunas. */
export function GrupoCards({ cards }: { cards: ThemeCard[] }) {
  // Card sozinho ocupa a linha: meia largura com o lado vazio parece defeito.
  const grade = cards.length > 1 ? "sm:grid-cols-2" : "";
  return (
    <ul className={`grid gap-3 ${grade}`}>
      {cards.map((c, i) => (
        <li key={i} className={c.width === "full" ? "sm:col-span-2" : undefined}>
          <LinkCard card={c} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Amostra do fundo do card (o quadradinho no cabeçalho do editor). Mesma
 * lógica de cor do card, sem o resto: quem olha a lista recolhida reconhece
 * cada card pela cor antes de ler o título.
 */
export function amostraDoCard(c: ThemeCard): CSSProperties {
  const { cor, clara } = corBase(c.color, c.customColor);
  if (c.imageUrl && c.imagePlacement === "background") {
    return { backgroundImage: "url(" + c.imageUrl + ")", backgroundSize: "cover", backgroundPosition: "center" };
  }
  if (c.style === "solid") return { backgroundColor: cor };
  if (c.style === "gradient") {
    return {
      backgroundImage:
        "linear-gradient(135deg, " + cor + ", color-mix(in oklab, " + cor + " 58%, " + (clara ? BRANCO : TINTA) + "))",
    };
  }
  if (c.style === "soft") {
    return {
      backgroundColor: "color-mix(in oklab, " + cor + " 14%, var(--color-surface))",
      boxShadow: "inset 0 0 0 1px color-mix(in oklab, " + cor + " 30%, var(--color-surface))",
    };
  }
  return {
    backgroundColor: "var(--color-surface)",
    boxShadow: "inset 0 0 0 1.5px color-mix(in oklab, " + cor + " 55%, var(--color-border))",
  };
}
