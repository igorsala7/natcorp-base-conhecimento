---
name: Natcorp Base de Conhecimento
description: Documentação, portal e assistente de IA da Natcorp, na identidade APEX v2 que o cliente já opera.
colors:
  roxo-natcorp: "#511c76"
  azul-profundo: "#2c1a63"
  rosa-preenchido: "#b03d6e"
  fio-rosa: "#c95788"
  realce-rose: "#e4a9c4"
  alerta-amarelo: "#f5b700"
  tinta: "#1b1238"
  grafite: "#4a4460"
  legenda: "#76708c"
  cinza-controle: "#8e88a3"
  nevoa: "#e9e5f1"
  nevoa-2: "#f1edf6"
  off-white: "#f4f2f7"
  quase-branco: "#fbf9fd"
  tela: "#fcfbfe"
  branco: "#ffffff"
  success: "#1f7a52"
  success-soft: "#e9f4ee"
  success-line: "#b7dcc8"
  warning: "#7a5300"
  warning-soft: "#fef4d6"
  warning-line: "#f2d68a"
  danger: "#b8323f"
  danger-soft: "#fdf1f2"
  danger-line: "#f1c4c9"
  info: "#a63f6e"
  info-soft: "#fbf0f5"
  info-line: "#efc9da"
typography:
  display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "clamp(2rem, 1.4rem + 2.6vw, 2.75rem)"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.02em"
    fontFeature: "\"ss04\" on"
  headline:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 800
    lineHeight: "2rem"
    letterSpacing: "-0.02em"
    fontFeature: "\"ss04\" on"
  title:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 800
    lineHeight: "1.5rem"
    letterSpacing: "-0.02em"
    fontFeature: "\"ss04\" on"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.7
    fontFeature: "\"ss04\" on"
  body-ui:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
    fontFeature: "\"ss04\" on"
  ui-dense:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.125rem"
    fontFeature: "\"ss04\" on"
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.375
    fontFeature: "\"ss04\" on"
  caption:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: "1rem"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.8125em"
    fontWeight: 500
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  2xl: "20px"
  full: "9999px"
spacing:
  block: "1.75rem"
  section: "4rem"
  page-gutter: "24px"
  measure: "72ch"
components:
  button-primary:
    backgroundColor: "{colors.roxo-natcorp}"
    textColor: "{colors.branco}"
    typography: "{typography.body-ui}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.azul-profundo}"
    textColor: "{colors.branco}"
  button-secondary:
    backgroundColor: "{colors.branco}"
    textColor: "{colors.roxo-natcorp}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.off-white}"
  button-ghost:
    textColor: "{colors.grafite}"
    rounded: "{rounded.md}"
    height: "40px"
  button-ghost-hover:
    backgroundColor: "{colors.off-white}"
    textColor: "{colors.tinta}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.branco}"
    rounded: "{rounded.md}"
    height: "40px"
  button-sm:
    height: "32px"
    padding: "0 12px"
  input:
    backgroundColor: "{colors.branco}"
    textColor: "{colors.tinta}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "8px 10px"
  field-label:
    textColor: "{colors.tinta}"
    typography: "{typography.label}"
  badge:
    backgroundColor: "{colors.off-white}"
    textColor: "{colors.grafite}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  card:
    backgroundColor: "{colors.branco}"
    rounded: "{rounded.xl}"
    padding: "16px"
  aviso:
    backgroundColor: "{colors.branco}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.lg}"
    padding: "16px"
  aviso-icone:
    rounded: "10px"
    size: "36px"
  dialog:
    backgroundColor: "{colors.branco}"
    rounded: "{rounded.2xl}"
    padding: "20px 24px"
  table-header:
    backgroundColor: "{colors.branco}"
    textColor: "{colors.tinta}"
    typography: "{typography.body-ui}"
    padding: "11px 16px 10px"
  table-row-hover:
    backgroundColor: "{colors.quase-branco}"
  segmented-active:
    backgroundColor: "{colors.off-white}"
    textColor: "{colors.roxo-natcorp}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
  tab-active:
    textColor: "{colors.roxo-natcorp}"
    padding: "8px 12px"
---

# Design System: Natcorp Base de Conhecimento

## Overview

**Creative North Star: "O Mesmo Produto nos Dois Lados"**

A plataforma veste a identidade APEX v2 que o cliente Natcorp já opera no ERP: quem sai do APEX e entra no portal, no editor ou no widget não deve perceber troca de produto. O cromo (menu lateral e barra superior) é escuro, em gradiente Azul Profundo para Roxo com brilhos rosa difusos; o conteúdo é claro, apoiado sobre a Tela lilás, e cada bloco ou tabela é assinado por um fio rosa sob o cabeçalho. Fora do cromo, a cor é parcimoniosa: Roxo em ação primária, link, aba ativa e foco; Rosa em traço e em seleção.

A densidade é calma na leitura e produtiva na ferramenta. O portal lê a 15px com entrelinha 1.7 numa medida de 72 caracteres, com o corpo em Grafite um tom abaixo dos títulos em Tinta. O admin trabalha em 14px e no degrau de densidade de 13px, com tabelas justas, separação só horizontal e hierarquia por espaço antes de linha. Não existe modo escuro: a marca não tem um.

A rota `/gestao`, embutida no APEX do cliente, conserva as cores anteriores à v2 através de `.tokens-legado`; botões (40px) e rótulos de campo (14px/500, sem caixa alta) seguem a v2 também ali, decisão aceita pelo dono em 17/10/2026.

**Key Characteristics:**
- Cromo escuro Azul para Roxo com brilho rosa; conteúdo claro sobre a Tela.
- Fio Rosa (2px) sob cabeçalho de bloco e de tabela; 3px sob o título da modal.
- Inter com "ss04" em tudo; títulos fechados a -0.02em, pesos 700 e 800.
- Neutros com viés roxo; nada de cinza puro.
- Toda cor de UI vem de token semântico; o cromo redefine os tokens em vez de reescrever controles.
- Raio escalonado por papel (8 / 12 / 16 / 20), selos em pílula.

## Colors

Uma paleta de três vozes da marca (Roxo, Azul, Rosa) sobre neutros lilás, com quatro papéis de estado medidos para AA.

### Primary
- **Roxo Natcorp** (#511c76): botão primário, link, aba e segmento ativos, texto de código inline, anel de foco e barra de citação. Mede 11,8:1 com branco.
- **Azul Profundo** (#2c1a63): hover do primário e base do cromo escuro; o gradiente do cromo vai dele ao Roxo.

### Secondary
- **Fio Rosa** (#c95788): o Rosa puro da marca, usado apenas como traço (fio sob cabeçalho, borda de campo em foco, sublinhado da aba ativa, `accent-color` nativo) e como brilho difuso no cromo e na Tela. Mede 4,04:1 e por isso nunca é texto.
- **Rosa Preenchido** (#b03d6e): o shade 600, para quando o Rosa precisa carregar texto branco ou ser tinta (botão de acento, asterisco de obrigatório, strings no realce de código). Mede 5,62:1.
- **Realce Rosé** (#e4a9c4): ícones, brilho e anel de foco sobre o cromo escuro (7,5:1 sobre o Azul).

### Tertiary
- **Alerta Amarelo** (#f5b700): só como preenchimento do quadrado de ícone do aviso de alerta, com a tinta de warning por cima (8,6:1). Nunca texto branco sobre ele.
- **Estado**: quatro papéis com tinta, fundo suave, borda e tinta-sobre-sólido (success, warning, danger, info, valores no frontmatter). A tinta mede de 5,30:1 a 6,85:1 sobre branco. Info é rosado (#a63f6e) para não competir com o Roxo; o Rosa de acento nunca significa erro.

### Neutral
- **Tinta** (#1b1238): títulos, rótulos, cabeçalho de tabela, texto forte (17,6:1).
- **Grafite** (#4a4460): corpo da documentação, texto secundário, célula de tabela (9,2:1). Texto secundário é texto, não legenda.
- **Legenda** (#76708c): placeholder e legenda; 4,7:1, o mínimo AA para texto pequeno.
- **Cinza de Controle** (#8e88a3): borda de input, select e checkbox em repouso (3,39:1, WCAG 1.4.11).
- **Névoa** (#e9e5f1) e **Névoa 2** (#f1edf6): bordas e divisores; o fio entre linhas de tabela.
- **Off-white** (#f4f2f7): aba e segmento ativos, hover de secundário e ghost, fundo de bloco de código.
- **Quase-branco** (#fbf9fd): hover de linha de tabela, o degrau mais leve.
- **Tela** (#fcfbfe): fundo das telas de trabalho, com brilho rosa a 5% no alto à direita. Portal e editor ficam em branco puro: são folhas de leitura.

### Named Rules
**The Token-Only Rule.** Nenhum componente referencia hex; toda cor de UI passa por `var(--color-*)`, e opacidade se aplica sobre o token (`bg-primary/10` vira `color-mix`).

**The Fio-Não-É-Texto Rule.** O Rosa puro (#c95788) é traço e brilho. Quando o Rosa precisa ser lido, usa-se o Rosa Preenchido (#b03d6e) ou mais escuro.

**The Cromo-Redefine Rule.** Dentro do cromo escuro os tokens mudam de valor (texto branco, primário branco com tinta Roxa, foco em Realce); painel que nasce do cromo e abre sobre a página volta aos tokens claros com `.superficie-clara`.

## Typography

**Display Font:** Inter (com system-ui, sans-serif)
**Body Font:** Inter (com system-ui, sans-serif)
**Label/Mono Font:** JetBrains Mono (com ui-monospace, monospace)

**Character:** uma grotesca neutra de documentação enterprise, com a ss04 ligada para que I, l e 1 se distingam em matrícula, código e nome. Títulos ganham personalidade pelo peso (800) e pelo espaçamento fechado, não por uma segunda família.

### Hierarchy
- **Display** (800, clamp 32 a 44px, 1.1): títulos de página fluidos do portal.
- **Headline** (800, 24px, 2rem, -0.02em): `<h1>` de toda página do admin pelo PageShell.
- **Title** (800, 16px, -0.02em): título de seção (`<h2>` do Section) e do painel lateral; a modal usa 18px/800.
- **Body** (400, 15px, 1.7, medida 72ch): corpo do portal, em Grafite. Escala do leitor: compacta 14px, padrão 15px, ampla 17px; títulos do conteúdo 20px/700 (h2 e h3) e 16px/700 (h4), sempre abaixo do título do artigo.
- **Body UI** (400, 14px, 1.25rem): botões (600), tabelas, campos (500), avisos.
- **UI Denso** (13px, 1.125rem): árvore, TOC, navegação lateral, painel de propriedades, chat do editor. É um papel, não mais um tamanho.
- **Label** (500, 14px, leading-snug, sem caixa alta): rótulo de campo, acima do controle, em Tinta.
- **Caption** (12px): hint, descrição de seção, contagem de toolbar, selo (600). Micro de 11px só para contagem dentro de aba.

### Named Rules
**The Fechado-a-Dois Rule.** h1, h2 e h3 levam -0.02em; títulos de UI usam 800, títulos de conteúdo 700, nunca menos.

**The Tabular Rule.** Tabela, `<time>` e contadores usam algarismos tabulares, para a coluna não dançar.

**The Sem-Caixa-Alta Rule.** Rótulo, cabeçalho de tabela, selo e título de seção são escritos em caixa normal; a caixa alta pertencia à máscara v1, descartada.

## Layout

O admin é um casco de cromo escuro (coluna lateral e barra superior) com o conteúdo sobre a Tela. Toda página passa pelo PageShell: padding de 24px, cabeçalho com título, descrição de até 68ch e ações à direita que descem para a linha de baixo quando falta espaço, abas 20px abaixo, conteúdo 24px abaixo do cabeçalho. A largura se escolhe pelo tipo de conteúdo: `prose` (72ch) para ler, `page` (56rem) para formulário e configuração, `wide` (80rem, padrão) para tabela e análise, `full` para canvas de duas colunas.

Seções empilham com 16px entre título e conteúdo; o ritmo vertical do portal usa bloco de 1.75rem e seção de 4rem, com parágrafo 14px abaixo e h2 com 32px acima. Conteúdo largo (tabela, grupo segmentado, código) rola dentro do próprio contêiner, nunca na página. Em ponteiro grosso, abas e segmentos sobem para 44px de alvo; no mouse a densidade fica.

## Elevation & Depth

Híbrido: superfícies de conteúdo se apoiam em borda Névoa com sombra muito suave; a profundidade forte fica com o que flutua. Todas as sombras têm viés de Tinta e de Roxo, nunca cinza neutro. O scrim de modal e painel é Azul 950 a 45% com blur de 3px.

### Shadow Vocabulary
- **Soft** (`0 1px 2px rgb(27 18 56 / 0.04), 0 8px 24px -8px rgb(27 18 56 / 0.12)`): cartão em repouso, botão de acento e de perigo.
- **Lift** (`0 2px 4px rgb(27 18 56 / 0.05), 0 24px 48px -16px rgb(81 28 118 / 0.25)`): popover e menu.
- **Modal** (`0 0 0 1px rgb(27 18 56 / 0.04), 0 2px 4px rgb(27 18 56 / 0.05), 0 32px 64px -20px rgb(81 28 118 / 0.35)`): modal e painel lateral.
- **Brilho Roxo de hover** (`0 12px 28px -10px rgb(81 28 118 / 0.55)`): o hover do botão primário; cartão interativo usa a variante `0 10px 24px -14px rgb(81 28 118 / 0.45)` com subida de 1px.

### Named Rules
**The Sombra-Tingida Rule.** Toda sombra é tingida de Tinta ou Roxo; cinza puro suja a marca.

**The Flutua-ou-Não Rule.** Elevação 1 é para superfície, 2 para o que flutua, 3 para modal. Cartão dentro de cartão não existe: o aviso dentro de cartão vira faixa `embutido`, com fio em cima e sem borda própria.

## Shapes

Raio escalonado por papel, na regra do APEX: campos, botões e segmentos 8px; painel interno, menu, aviso e grupo segmentado 12px; cartão, região e moldura de tabela 16px; modal 20px; 6px para código inline. O quadrado de ícone do aviso tem 10px. Selos e o botão circular de fechar da modal são pílulas. Bordas são de 1px em Névoa; o único traço espesso é o fio Rosa (2px, 3px na modal) e o sublinhado de aba ativa (2px Rosa).

## Components

### Buttons
Sólidos e confiantes, sem gradiente.
- **Shape:** cantos suaves (8px), 14px/600, ícone de 16px.
- **Primary:** Roxo com texto branco, 40px de altura e 18px laterais; sombra mínima em repouso.
- **Hover / Focus:** hover em Azul Profundo com o brilho roxo difuso, `active` desce 1px; foco em outline de 2px no anel com offset de 2px. Transição de 280ms na curva da marca.
- **Secondary:** outline com borda Roxa a 35% e texto Roxo sobre branco; hover acende a borda (60%) e pinta Off-white.
- **Ghost:** texto Grafite, hover Off-white com Tinta. **Warning:** fundo, borda e tinta de warning. **Accent** (Rosa Preenchido) e **Danger** sólidos, hover por brilho. Botão de ícone de perigo é sutil: cor só no hover.
- **Tamanhos:** sm 32px (12px), md 40px, lg 44px, ícone 32x32. Carregamento troca o ícone-líder pelo giro, sem acrescentar ícone.

### Chips (Badges)
- **Style:** pílula, 12px/600, sem caixa alta, fundo suave do tom com tinta do tom (neutro, success, primary, accent, info, warning, danger).
- **State:** o texto sempre diz o estado por extenso; a cor nunca carrega o significado sozinha.

### Cards / Containers
- **Corner Style:** 16px.
- **Background:** branco.
- **Shadow Strategy:** Soft em repouso; Lift para o que flutua (ver Elevation & Depth).
- **Border:** 1px Névoa; elevação 0 dispensa borda e separa por espaço.
- **Internal Padding:** 12, 16 (padrão) ou 24px.

### Inputs / Fields
- **Style:** branco, borda Cinza de Controle, 8px, 14px/500 em Tinta, placeholder 400 em Legenda; altura vinda do padding (cerca de 38px).
- **Focus:** foco Rosa, "rosa é para o que se escolhe": borda Fio Rosa mais anel de 1px, sem mudar o tamanho; hover antecipa com borda Rosa a 60%.
- **Error / Disabled:** erro com borda danger e anel de 3px a 15%, mensagem 12px/500 logo abaixo com `role="alert"`; desabilitado em Quase-branco com texto Grafite.
- **Field:** rótulo visível acima (Label), hint persistente em 12px, erro substitui o hint; o Field injeta `aria-describedby` e `aria-invalid`.

### Navigation
- **Cromo:** coluna lateral e barra superior escuras com gradiente Azul para Roxo e brilhos rosa; texto branco, secundário a 80%, foco em Realce Rosé.
- **Abas (Tabs):** 14px, ativa em 600 Roxo com sublinhado Rosa de 2px sobre a borda Névoa; inativa em Grafite, hover com sublinhado Cinza de Controle. Estado na URL; separador vertical entre famílias de abas.
- **Segmented:** troca um valor (filtro, período), não uma região. Grupo branco com borda Névoa e raio 12px; opção 12px/600, ativa em Off-white com texto Roxo, sem sombra.

### Tabelas
- **Cabeçalho:** branco, 14px/700 em Tinta, sem caixa alta, com o fio Rosa de 2px embaixo.
- **Linhas:** separação só horizontal em Névoa 2; hover em Quase-branco. Zebra desligada por padrão; ligável por tabela (`data-striped`). Bordas configuráveis (horizontal, grade, nenhuma).
- **Moldura do admin:** 16px de raio, borda Névoa, rolagem horizontal interna alcançável por teclado.

### Aviso
Um cartão discreto, não um bloco pintado: branco, borda Névoa, 12px, título 700 em Tinta e texto Grafite. A cor de estado vive só no quadrado de ícone (36px, raio 10px): alerta em Amarelo com glifo de warning, erro em danger, info em Roxo, ok em success, glifos brancos.

### Modal e Painel Lateral
Modal com raio 20px, sombra Modal, título 18px/800 sobre o fio Rosa de 3px, corpo rolável com cabeçalho e rodapé fixos, fechar circular em Off-white. Painel lateral entra pela borda a que pertence (180ms), com fio Rosa de 2px sob o título e rodapé fixo de ações.

### Fio Rosa (assinatura)
O traço de 2px em Fio Rosa sob o cabeçalho de cada bloco e de cada tabela, 3px sob o título da modal. É a marca da v2 e o elemento que identifica uma tela como Natcorp.

## Do's and Don'ts

### Do:
- **Do** usar token semântico em toda cor de UI e aplicar opacidade sobre o token.
- **Do** assinar cabeçalho de bloco e de tabela com o fio Rosa de 2px (3px na modal).
- **Do** usar Rosa Preenchido (#b03d6e) quando o Rosa precisar ser texto ou carregar texto branco.
- **Do** manter borda de controle em Cinza de Controle (3,39:1) e foco de campo em Rosa.
- **Do** escolher a largura de página pelo tipo de conteúdo (prose, page, wide, full).
- **Do** usar 13px (UI Denso) para árvore, TOC e navegação lateral, e 15px/1.7 no corpo de leitura.
- **Do** manter algarismos tabulares em tabela, data e contador.
- **Do** devolver painéis que nascem no cromo aos tokens claros com `.superficie-clara`.

### Don't:
- **Don't** usar gradiente em botão; o primário é Roxo sólido.
- **Don't** escrever o Rosa puro (#c95788) como texto.
- **Don't** usar caixa alta em rótulo, cabeçalho de tabela, selo ou título de seção.
- **Don't** usar sombra de cinza neutro.
- **Don't** pintar o fundo inteiro do aviso com a cor de estado; a cor fica no quadrado do ícone.
- **Don't** pôr cartão dentro de cartão.
- **Don't** criar modo escuro nem variantes `dark:` novas.
- **Don't** deixar conteúdo largo rolar a página na horizontal.
- **Don't** aplicar as cores v2 em `/gestao`; ali valem os tokens de `.tokens-legado`.
