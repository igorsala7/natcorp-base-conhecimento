"use client";

import { useState } from "react";
import {
  ArrowDown, ArrowUp, Bold, ChevronDown, Copy, Italic, Plus, Strikethrough, Trash2, Underline,
  type LucideIcon,
} from "lucide-react";
import { Input, controlClass } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Segmented, addItemClass } from "@/components/ui/segmented";
import { IconPicker } from "@/components/editor/blocks/icon-picker";
import { amostraDoCard } from "@/components/portal/link-card";
import {
  CARD_PADRAO,
  CARD_POSICOES,
  ROTULO_REGIAO,
  type CardCor,
  type CardFormato,
  type CardIcone,
  type CardPosicao,
  type ThemeCard,
} from "@/lib/portal/theme";
import { ImagemCampo } from "./imagem-campo";

/**
 * Editor dos cards com link da home.
 *
 * Muitas opções por card, então cada card é um bloco RECOLHÍVEL (um aberto por
 * vez) com quatro abas: Conteúdo, Fundo, Formato e Texto. Para quem não quer
 * decidir dez coisas, os "modelos prontos" aplicam um visual inteiro num
 * clique e mostram a cor do resultado antes do clique. A prévia ao lado é o
 * próprio componente do portal, então nada aqui precisa imitar o resultado.
 */

export const CARD_NOVO: ThemeCard = { title: "", text: "", url: "", ...CARD_PADRAO };

/** As quatro chaves antigas de `icon` e o ícone do catálogo que desenha igual. */
export const ICONE_LEGADO_CHAVE: Record<CardIcone, string> = {
  link: "link",
  video: "play",
  document: "book",
  support: "lifeBuoy",
};

/** Ícone mostrado no seletor: o do catálogo, ou o antigo traduzido; "none" = sem. */
function chaveDoIcone(c: ThemeCard): string | undefined {
  if (c.iconKey === "none") return undefined;
  return c.iconKey || ICONE_LEGADO_CHAVE[c.icon];
}

const ROTULO_POSICAO: Record<CardPosicao, string> = {
  group: "Junto dos outros cards",
  start: "No topo da página",
  opening: "Logo após a abertura",
  featured: `Depois de: ${ROTULO_REGIAO.featured}`,
  categories: `Depois de: ${ROTULO_REGIAO.categories}`,
  top: `Depois de: ${ROTULO_REGIAO.top}`,
  recent: `Depois de: ${ROTULO_REGIAO.recent}`,
  support: `Depois de: ${ROTULO_REGIAO.support}`,
  subscribe: `Depois de: ${ROTULO_REGIAO.subscribe}`,
};

/** Cores com nome de gente, não de token. A personalizada abre o seletor. */
const CORES: { valor: Exclude<CardCor, "custom">; nome: string; css: string }[] = [
  { valor: "brand", nome: "Cor da marca", css: "var(--color-primary)" },
  { valor: "accent", nome: "Rosa", css: "var(--color-accent)" },
  { valor: "contrast", nome: "Azul", css: "var(--color-primary-hover)" },
  { valor: "ink", nome: "Escuro", css: "var(--color-text)" },
];

/** Visual inteiro num clique. Não toca em conteúdo, ícone, posição nem imagem. */
const MODELOS: { nome: string; dica: string; patch: Partial<ThemeCard> }[] = [
  {
    nome: "Discreto",
    dica: "Contorno fino, ícone ao lado",
    patch: { style: "outline", texture: "none", layout: "row", shape: "rounded", titleSize: "md", titleFormat: [] },
  },
  {
    nome: "Suave",
    dica: "Fundo levemente tingido",
    patch: { style: "soft", texture: "none", layout: "row", shape: "rounded", titleSize: "md", titleFormat: [] },
  },
  {
    nome: "Destaque",
    dica: "Cor cheia com pontilhado, ícone em cima",
    patch: { style: "solid", texture: "dots", layout: "stack", shape: "rounded", titleSize: "lg", titleFormat: ["bold"] },
  },
  {
    nome: "Degradê",
    dica: "Degradê com grade, cantos redondos",
    patch: { style: "gradient", texture: "grid", layout: "stack", shape: "round", titleSize: "lg", titleFormat: ["bold"] },
  },
  {
    nome: "Faixa",
    dica: "Linha inteira, título grande",
    patch: {
      style: "gradient", texture: "noise", layout: "row", shape: "round", titleSize: "xl", titleFormat: ["bold"], width: "full",
    },
  },
  {
    nome: "Centralizado",
    dica: "Tudo no meio, bom para chamadas curtas",
    patch: { style: "soft", texture: "none", layout: "center", shape: "round", titleSize: "lg", titleFormat: ["bold"] },
  },
];

const FORMATOS: { valor: CardFormato; nome: string; Icone: LucideIcon }[] = [
  { valor: "bold", nome: "Negrito", Icone: Bold },
  { valor: "italic", nome: "Itálico", Icone: Italic },
  { valor: "underline", nome: "Sublinhado", Icone: Underline },
  { valor: "strike", nome: "Riscado", Icone: Strikethrough },
];

type Aba = "conteudo" | "fundo" | "formato" | "texto";

const rotuloCampo = "mb-1 block text-xs font-medium text-text-muted";

function Campo({ rotulo, children, dica }: { rotulo: string; children: React.ReactNode; dica?: string }) {
  return (
    <div className="min-w-0">
      <span className={rotuloCampo}>{rotulo}</span>
      {children}
      {dica && <p className="mt-1 text-xs text-text-muted">{dica}</p>}
    </div>
  );
}

/** Botões liga/desliga de formatação (aria-pressed), como numa barra de texto. */
function Formatacao({
  valor,
  onChange,
  rotulo,
}: {
  valor: CardFormato[];
  onChange: (v: CardFormato[]) => void;
  rotulo: string;
}) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex rounded-md border border-border bg-surface p-0.5">
      {FORMATOS.map(({ valor: f, nome, Icone }) => {
        const ligado = valor.includes(f);
        return (
          <button
            key={f}
            type="button"
            title={nome}
            aria-label={nome}
            aria-pressed={ligado}
            onClick={() => onChange(ligado ? valor.filter((x) => x !== f) : [...valor, f])}
            className={`flex size-8 items-center justify-center rounded-[6px] transition-colors ${
              ligado ? "bg-surface-2 text-primary" : "text-text-muted hover:bg-surface-hover hover:text-text"
            }`}
          >
            <Icone className="size-4" />
          </button>
        );
      })}
    </div>
  );
}

function SeletorCor({ card, onChange }: { card: ThemeCard; onChange: (p: Partial<ThemeCard>) => void }) {
  const custom = card.color === "custom";
  return (
    <div role="radiogroup" aria-label="Cor do card" className="flex flex-wrap items-center gap-2">
      {CORES.map((k) => {
        const ativo = card.color === k.valor;
        return (
          <button
            key={k.valor}
            type="button"
            role="radio"
            aria-checked={ativo}
            title={k.nome}
            aria-label={k.nome}
            onClick={() => onChange({ color: k.valor })}
            className={`size-8 rounded-full border-2 transition-shadow ${
              ativo ? "border-surface shadow-[0_0_0_2px_var(--color-primary)]" : "border-surface shadow-[0_0_0_1px_var(--color-border)]"
            }`}
            style={{ backgroundColor: k.css }}
          />
        );
      })}
      <label
        title="Cor personalizada"
        className={`relative flex h-8 cursor-pointer items-center gap-2 rounded-full border pl-1 pr-3 text-xs font-medium ${
          custom ? "border-primary text-primary" : "border-border text-text-muted hover:text-text"
        }`}
      >
        <span
          aria-hidden
          className="size-6 rounded-full"
          style={{
            background: card.customColor
              ? card.customColor
              : "conic-gradient(var(--color-accent), var(--color-primary), var(--color-primary-hover), var(--color-accent))",
          }}
        />
        {card.customColor && custom ? card.customColor.toUpperCase() : "Outra cor"}
        <input
          type="color"
          aria-label="Escolher outra cor"
          role="radio"
          aria-checked={custom}
          value={card.customColor ?? "#511c76"}
          onChange={(e) => onChange({ color: "custom", customColor: e.target.value })}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}

function CardAberto({
  card: c,
  numero,
  set,
  enviando,
  onEnviarImagem,
}: {
  card: ThemeCard;
  numero: number;
  set: (p: Partial<ThemeCard>) => void;
  enviando: boolean;
  onEnviarImagem: () => void;
}) {
  const [aba, setAba] = useState<Aba>("conteudo");
  const pintado = c.style === "solid" || c.style === "gradient" || (!!c.imageUrl && c.imagePlacement === "background");

  return (
    <div className="space-y-4 border-t border-border-soft px-3 pb-3 pt-3">
      <div>
        <span className={rotuloCampo}>Modelos prontos</span>
        <div className="flex flex-wrap gap-1.5">
          {MODELOS.map((m) => (
            <button
              key={m.nome}
              type="button"
              title={m.dica}
              onClick={() => set(m.patch)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface py-1 pl-1 pr-2.5 text-xs font-medium text-text transition-colors hover:border-primary hover:text-primary"
            >
              <span aria-hidden className="size-4 rounded-full" style={amostraDoCard({ ...c, ...m.patch })} />
              {m.nome}
            </button>
          ))}
        </div>
      </div>

      <Segmented<Aba>
        aria-label={`Seções do card ${numero}`}
        value={aba}
        onChange={setAba}
        options={[
          { value: "conteudo", label: "Conteúdo" },
          { value: "fundo", label: "Fundo" },
          { value: "formato", label: "Formato" },
          { value: "texto", label: "Texto" },
        ]}
      />

      {aba === "conteudo" && (
        <div className="space-y-3">
          <Campo rotulo="Título">
            <Input
              value={c.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="Ex.: Vídeos do Sistema"
              aria-label={`Título do card ${numero}`}
              maxLength={60}
            />
          </Campo>
          <Campo rotulo="Texto de apoio (opcional)">
            <textarea
              value={c.text}
              onChange={(e) => set({ text: e.target.value })}
              placeholder="Uma frase dizendo o que a pessoa encontra ao clicar"
              aria-label={`Texto do card ${numero}`}
              rows={2}
              maxLength={200}
              className={controlClass}
            />
          </Campo>
          <Campo rotulo="Endereço" dica="Site externo abre em nova aba; caminho /… abre aqui mesmo.">
            <Input
              value={c.url}
              onChange={(e) => set({ url: e.target.value })}
              placeholder="https://… ou /caminho"
              aria-label={`Endereço do card ${numero}`}
            />
          </Campo>
          <div className="grid grid-cols-2 gap-2">
            <Campo rotulo="Botão de ação (opcional)">
              <Input
                value={c.cta}
                onChange={(e) => set({ cta: e.target.value })}
                placeholder="Ex.: Assistir agora"
                aria-label={`Botão de ação do card ${numero}`}
                maxLength={30}
              />
            </Campo>
            <Campo rotulo="Selo (opcional)">
              <Input
                value={c.badge}
                onChange={(e) => set({ badge: e.target.value })}
                placeholder="Ex.: Novo"
                aria-label={`Selo do card ${numero}`}
                maxLength={20}
              />
            </Campo>
          </div>
          <Campo rotulo="Ícone">
            <IconPicker
              value={chaveDoIcone(c)}
              onChange={(k) => {
                // Ícone com equivalente antigo vai também em `icon`: quem ainda
                // roda a versão anterior do portal vê o mesmo desenho.
                const legado = (Object.keys(ICONE_LEGADO_CHAVE) as CardIcone[]).find(
                  (l) => ICONE_LEGADO_CHAVE[l] === k,
                );
                set(k ? { iconKey: k, icon: legado ?? "link" } : { iconKey: "none" });
              }}
            />
          </Campo>
          <Campo rotulo="Posição na página">
            <Select
              value={c.position}
              onChange={(v) => set({ position: v as CardPosicao })}
              aria-label={`Posição na página do card ${numero}`}
              className={controlClass}
            >
              {CARD_POSICOES.map((k) => (
                <option key={k} value={k}>
                  {ROTULO_POSICAO[k]}
                </option>
              ))}
            </Select>
          </Campo>
        </div>
      )}

      {aba === "fundo" && (
        <div className="space-y-3">
          <Campo rotulo="Tipo de fundo">
            <Segmented
              aria-label={`Tipo de fundo do card ${numero}`}
              value={c.style}
              onChange={(style) => set({ style })}
              options={[
                { value: "outline", label: "Contorno" },
                { value: "soft", label: "Suave" },
                { value: "solid", label: "Cor cheia" },
                { value: "gradient", label: "Degradê" },
              ]}
            />
          </Campo>
          <Campo
            rotulo="Cor"
            dica={pintado ? "O texto fica branco ou escuro sozinho, conforme a cor, para continuar legível." : undefined}
          >
            <SeletorCor card={c} onChange={set} />
          </Campo>
          <Campo rotulo="Textura">
            <Segmented
              aria-label={`Textura do card ${numero}`}
              value={c.texture}
              onChange={(texture) => set({ texture })}
              options={[
                { value: "none", label: "Nenhuma" },
                { value: "grid", label: "Grade" },
                { value: "dots", label: "Pontos" },
                { value: "noise", label: "Granulado" },
              ]}
            />
          </Campo>
          <ImagemCampo
            rotulo="Imagem (opcional)"
            rotuloClassName={rotuloCampo}
            valor={c.imageUrl}
            enviando={enviando}
            onEnviar={onEnviarImagem}
            onLimpar={() => set({ imageUrl: null })}
            dica={c.imageUrl ? undefined : "Foto, print da tela ou capa do vídeo. JPG, PNG ou WebP."}
          />
          {c.imageUrl && (
            <Campo
              rotulo="Onde a imagem entra"
              dica={
                c.imagePlacement === "side" && c.layout !== "row"
                  ? "Ao lado só vale com o ícone ao lado (aba Formato); empilhado, a imagem vai para o topo."
                  : c.imagePlacement === "background"
                    ? "A foto ganha um véu na cor do card e o texto fica branco."
                    : undefined
              }
            >
              <Segmented
                aria-label={`Lugar da imagem do card ${numero}`}
                value={c.imagePlacement}
                onChange={(imagePlacement) => set({ imagePlacement })}
                options={[
                  { value: "top", label: "No topo" },
                  { value: "side", label: "Ao lado" },
                  { value: "background", label: "De fundo" },
                ]}
              />
            </Campo>
          )}
        </div>
      )}

      {aba === "formato" && (
        <div className="space-y-3">
          <Campo rotulo="Disposição">
            <Segmented
              aria-label={`Disposição do card ${numero}`}
              value={c.layout}
              onChange={(layout) => set({ layout })}
              options={[
                { value: "row", label: "Ícone ao lado" },
                { value: "stack", label: "Ícone em cima" },
                { value: "center", label: "Centralizado" },
              ]}
            />
          </Campo>
          <Campo rotulo="Cantos">
            <Segmented
              aria-label={`Cantos do card ${numero}`}
              value={c.shape}
              onChange={(shape) => set({ shape })}
              options={[
                { value: "square", label: "Retos" },
                { value: "rounded", label: "Arredondados" },
                { value: "round", label: "Redondos" },
              ]}
            />
          </Campo>
          <Campo rotulo="Largura" dica="Card sozinho no seu lugar sempre ocupa a linha inteira.">
            <Segmented
              aria-label={`Largura do card ${numero}`}
              value={c.width}
              onChange={(width) => set({ width })}
              options={[
                { value: "half", label: "Meia linha" },
                { value: "full", label: "Linha inteira" },
              ]}
            />
          </Campo>
        </div>
      )}

      {aba === "texto" && (
        <div className="space-y-3">
          <Campo rotulo="Tamanho do título" dica="O texto de apoio, o ícone e o respiro do card acompanham.">
            <Segmented
              aria-label={`Tamanho do título do card ${numero}`}
              value={c.titleSize}
              onChange={(titleSize) => set({ titleSize })}
              options={[
                { value: "sm", label: "Pequeno" },
                { value: "md", label: "Médio" },
                { value: "lg", label: "Grande" },
                { value: "xl", label: "Muito grande" },
              ]}
            />
          </Campo>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <Campo rotulo="Estilo do título">
              <Formatacao
                rotulo={`Estilo do título do card ${numero}`}
                valor={c.titleFormat}
                onChange={(titleFormat) => set({ titleFormat })}
              />
            </Campo>
            <Campo rotulo="Estilo do texto de apoio">
              <Formatacao
                rotulo={`Estilo do texto do card ${numero}`}
                valor={c.textFormat}
                onChange={(textFormat) => set({ textFormat })}
              />
            </Campo>
          </div>
        </div>
      )}
    </div>
  );
}

/** Botão de 28px do cabeçalho do card (o `Button` de ícone tem 36). */
function AcaoCard({
  rotulo,
  onClick,
  disabled,
  perigo,
  children,
}: {
  rotulo: string;
  onClick: () => void;
  disabled?: boolean;
  perigo?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={rotulo}
      aria-label={rotulo}
      disabled={disabled}
      onClick={onClick}
      className={`flex size-7 shrink-0 items-center justify-center rounded-[6px] text-text-muted transition-colors hover:bg-surface-2 disabled:pointer-events-none disabled:opacity-35 ${
        perigo ? "hover:text-danger" : "hover:text-text"
      }`}
    >
      {children}
    </button>
  );
}

export function CardsEditor({
  cards,
  max,
  onChange,
  enviarImagem,
}: {
  cards: ThemeCard[];
  max: number;
  onChange: (cards: ThemeCard[]) => void;
  /** Abre o seletor de arquivo, envia e devolve a URL (null se falhou ou cancelou). */
  enviarImagem: (pronto: (url: string | null) => void) => void;
}) {
  // Um card aberto por vez: com quatro abas cada, dois abertos viram rolagem.
  const [aberto, setAberto] = useState<number | null>(cards.length === 1 ? 0 : null);
  const [enviando, setEnviando] = useState<number | null>(null);

  const set = (i: number, patch: Partial<ThemeCard>) =>
    onChange(cards.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const mover = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= cards.length) return;
    const nova = [...cards];
    [nova[i], nova[j]] = [nova[j]!, nova[i]!];
    onChange(nova);
    if (aberto === i) setAberto(j);
    else if (aberto === j) setAberto(i);
  };

  return (
    <div className="space-y-2">
      {cards.map((c, i) => {
        const estaAberto = aberto === i;
        return (
          <div key={i} className="overflow-hidden rounded-md border border-border bg-surface">
            <div className="flex items-center gap-1 py-1.5 pl-2 pr-1">
              <button
                type="button"
                onClick={() => setAberto(estaAberto ? null : i)}
                aria-expanded={estaAberto}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[6px] px-1 py-1 text-left hover:bg-surface-hover"
              >
                <span aria-hidden className="size-6 shrink-0 rounded-[6px]" style={amostraDoCard(c)} />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm font-medium ${c.title ? "text-text" : "text-text-muted"}`}>
                    {c.title || `Card ${i + 1} sem título`}
                  </span>
                  <span className="block truncate text-xs text-text-muted">{ROTULO_POSICAO[c.position]}</span>
                </span>
                <ChevronDown
                  aria-hidden
                  className={`size-4 shrink-0 text-text-muted transition-transform duration-200 ${estaAberto ? "rotate-180" : ""}`}
                />
              </button>
              {/* Ações compactas: na coluna estreita do editor, quatro botões
                  de 36px comiam o título do card. Subir/descer só com 2+. */}
              {cards.length > 1 && (
                <>
                  <AcaoCard rotulo={`Subir card ${i + 1}`} disabled={i === 0} onClick={() => mover(i, -1)}>
                    <ArrowUp className="size-3.5" />
                  </AcaoCard>
                  <AcaoCard rotulo={`Descer card ${i + 1}`} disabled={i === cards.length - 1} onClick={() => mover(i, 1)}>
                    <ArrowDown className="size-3.5" />
                  </AcaoCard>
                </>
              )}
              <AcaoCard
                rotulo={`Duplicar card ${i + 1}`}
                disabled={cards.length >= max}
                onClick={() => {
                  onChange([...cards.slice(0, i + 1), { ...c }, ...cards.slice(i + 1)]);
                  setAberto(i + 1);
                }}
              >
                <Copy className="size-3.5" />
              </AcaoCard>
              <AcaoCard
                rotulo={`Remover card ${i + 1}`}
                perigo
                onClick={() => {
                  onChange(cards.filter((_, j) => j !== i));
                  setAberto(null);
                }}
              >
                <Trash2 className="size-3.5" />
              </AcaoCard>
            </div>
            {estaAberto && (
              <CardAberto
                card={c}
                numero={i + 1}
                set={(p) => set(i, p)}
                enviando={enviando === i}
                onEnviarImagem={() => {
                  setEnviando(i);
                  enviarImagem((url) => {
                    setEnviando(null);
                    if (url) set(i, { imageUrl: url });
                  });
                }}
              />
            )}
          </div>
        );
      })}
      {cards.length < max && (
        <button
          type="button"
          className={addItemClass}
          onClick={() => {
            onChange([...cards, { ...CARD_NOVO }]);
            setAberto(cards.length);
          }}
        >
          <Plus className="size-3.5" /> Adicionar card
        </button>
      )}
    </div>
  );
}
