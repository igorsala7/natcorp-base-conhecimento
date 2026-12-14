import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";
import typography from "@tailwindcss/typography";

/**
 * Escalas 50→950 derivadas da paleta da marca (CLAUDE.md, Parte 6.1):
 *   Roxo (principal)   #511C76  → brand.purple.700
 *   Rosa (secundária)  #C95788  → brand.pink.500
 *   Azul (contraste)   #2C1A63  → brand.blue.800
 * Neutros com leve viés roxo/azulado (~270°) para conversar com a marca.
 *
 * Componentes NÃO referenciam estas escalas diretamente para cor de UI —
 * usam os tokens semânticos (var(--color-*)) definidos em globals.css.
 * As escalas cruas existem para fundos suaves, bordas e acentos (ex.: purple-50
 * em callouts, purple-200 em bordas) e para o tema por cliente (spaces.theme).
 */
/**
 * TOKEN QUE ACEITA OPACIDADE.
 *
 * `bg-primary/10` não gerava CSS nenhum: com a cor escrita como
 * `"var(--color-primary)"`, o Tailwind 3 não tem onde pôr o canal alfa e
 * descarta a classe EM SILÊNCIO. Eram dezenas de usos no código (chip ativo,
 * selo "Ligada", moldura de formulário de edição) que nunca pintaram nada.
 *
 * Com a cor como função, o modificador vira `color-mix` sobre o próprio
 * token: o valor continua vindo do CSS (e do `.cromo-marca`, que redefine os
 * tokens), e `/10` passa a significar 10%.
 */
function token(nome: string): string {
  // `opacityValue` chega como texto ("0.1", "var(--tw-bg-opacity)") OU como
  // número (o plugin de `transparent` passa 0); por isso o `String`.
  const cor = ({ opacityValue }: { opacityValue?: string | number }) => {
    const alfa = opacityValue === undefined ? undefined : String(opacityValue);
    return alfa === undefined || alfa.startsWith("var(--tw-")
      ? `var(--${nome})`
      : `color-mix(in srgb, var(--${nome}) calc(${alfa} * 100%), transparent)`;
  };
  // O Tailwind 3 aceita função como cor em tempo de execução (é o mecanismo
  // documentado para cor com variável), mas o tipo `Config` só declara string.
  return cor as unknown as string;
}

const config: Config = {
  // Sem modo escuro (decisão do dono, 16/10/2026). Nenhum elemento recebe a
  // classe `.dark`, então as variantes `dark:` que restam no código são inertes.
  darkMode: "class",
  content: [
    "./src/**/*.{ts,tsx,mdx}",
    "./src/app/**/*.{ts,tsx,mdx}",
    "./src/components/**/*.{ts,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          purple: {
            50: "#F7F4FA",
            100: "#EEE7F3",
            200: "#DBCBE7",
            300: "#C0A6D5",
            400: "#9E77BC",
            500: "#8153A3",
            600: "#683A8B",
            700: "#511C76",
            800: "#431862",
            900: "#34134B",
            950: "#220C32",
          },
          pink: {
            50: "#FCF3F7",
            100: "#FAE6EF",
            200: "#F4CADD",
            300: "#ECA3C2",
            400: "#DE76A1",
            500: "#C95788",
            600: "#B03D6E",
            700: "#922E58",
            800: "#792749",
            900: "#66233F",
            950: "#3D1122",
          },
          blue: {
            50: "#F3F2F9",
            100: "#E7E4F2",
            200: "#CBC5E3",
            300: "#A79ECF",
            400: "#7C6FB4",
            500: "#5A4B9B",
            600: "#453885",
            700: "#382C6E",
            800: "#2C1A63",
            900: "#221551",
            950: "#150C33",
          },
          // Neutros harmonizados (viés ~270°, saturação baixa).
          gray: {
            50: "#FAFAFB",
            100: "#F4F3F6",
            200: "#E8E6EC",
            300: "#D5D2DC",
            400: "#A9A4B5",
            500: "#7C7688",
            600: "#5C5768",
            700: "#47424F",
            800: "#302C38",
            900: "#201D26",
            950: "#141119",
          },
        },
        // Tokens semânticos — mapeados para CSS variables (globals.css).
        // É isto que permite trocar tema por cliente sem tocar em componente.
        bg: token("color-bg"),
        surface: token("color-surface"),
        "surface-2": token("color-surface-2"),
        "surface-hover": token("color-surface-hover"),
        canvas: token("color-canvas"),
        border: token("color-border"),
        "border-soft": token("color-border-soft"),
        "border-strong": token("color-border-strong"),
        text: token("color-text"),
        "text-muted": token("color-text-muted"),
        "text-subtle": token("color-text-subtle"),
        primary: {
          DEFAULT: token("color-primary"),
          hover: token("color-primary-hover"),
          fg: token("color-primary-fg"),
        },
        accent: {
          DEFAULT: token("color-accent"),
          fg: token("color-accent-fg"),
        },
        /** O fio rosa da marca (traço, nunca texto) e o realce sobre escuro. */
        fio: token("color-fio"),
        alerta: token("color-alerta"),
        realce: token("color-realce"),
        ring: token("color-focus-ring"),
        /**
         * ESTADO — semântico, e separado do acento de propósito.
         *
         * A cor de estado responde "isto está bem / precisa de atenção / deu
         * errado". Ela não é decoração e não deve competir com a marca: por
         * isso não sai da escala roxa/rosa, e por isso o rosa do acento nunca
         * deve significar "erro".
         *
         * Uso:
         *   text-danger              tinta sobre fundo claro
         *   bg-danger-soft           fundo suave do aviso
         *   border-danger-line       borda dele
         *   bg-danger text-danger-on preenchimento sólido
         *
         * Os quatro papéis existem porque um aviso precisa dos quatro. Quando
         * só havia `bg-red-50` e `text-red-700` do Tailwind, cada tela
         * improvisava a combinação — e as improvisações divergiram.
         */
        success: {
          DEFAULT: token("color-success"),
          soft: token("color-success-soft"),
          line: token("color-success-line"),
          on: token("color-success-on"),
        },
        warning: {
          DEFAULT: token("color-warning"),
          soft: token("color-warning-soft"),
          line: token("color-warning-line"),
          on: token("color-warning-on"),
        },
        danger: {
          DEFAULT: token("color-danger"),
          soft: token("color-danger-soft"),
          line: token("color-danger-line"),
          on: token("color-danger-on"),
        },
        info: {
          DEFAULT: token("color-info"),
          soft: token("color-info-soft"),
          line: token("color-info-line"),
          on: token("color-info-on"),
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        // Geist Mono continua no código: monoespaçada de qualidade, já local.
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
      },
      maxWidth: {
        // Medida de linha ideal para leitura de documentação (~65–75ch).
        prose: "72ch",
      },
      // Escala de RAIO — antes eram 5 valores soltos espalhados pelo código.
      /**
       * TIPOGRAFIA — a fiação que faltava.
       *
       * Os tokens `--text-*` existiam em globals.css e NUNCA chegavam ao JSX: a
       * chave `fontSize` não existia aqui, então `text-4xl` resolvia para o
       * default do Tailwind. Sem um degrau alcançável, 166 lugares escreveram
       * `text-[Npx]` à mão — incluindo três grafias para o mesmo tamanho.
       *
       * TUPLA, não string: mapear só o tamanho descarta o line-height default e
       * deixa o `line-height: 1.7` do body vazar para todo `text-xs`/`text-sm` —
       * regressão silenciosa em mais de mil lugares. Os line-heights abaixo são
       * exatamente os do Tailwind, de propósito: a única mudança visual desta
       * fiação é `text-4xl`, que passa a ser fluido.
       */
      fontSize: {
        "2xs": ["var(--text-2xs)", { lineHeight: "0.875rem" }],
        xs: ["var(--text-xs)", { lineHeight: "1rem" }],
        // 13px — densidade de interface. Ver o bloco em globals.css.
        ui: ["var(--text-ui)", { lineHeight: "1.125rem" }],
        sm: ["var(--text-sm)", { lineHeight: "1.25rem" }],
        base: ["var(--text-base)", { lineHeight: "1.5rem" }],
        lg: ["var(--text-lg)", { lineHeight: "1.75rem" }],
        xl: ["var(--text-xl)", { lineHeight: "1.75rem" }],
        "2xl": ["var(--text-2xl)", { lineHeight: "2rem" }],
        "3xl": ["var(--text-3xl)", { lineHeight: "2.25rem" }],
        "4xl": ["var(--text-4xl)", { lineHeight: "1.1" }],
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        DEFAULT: "var(--radius-md)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        "2xl": "var(--radius-2xl)",
      },
      // Escala de ELEVAÇÃO: 1 superfície, 2 popover/menu, 3 modal.
      // Sombras curtas, baixa opacidade e viés roxo (cinza puro "suja" a marca).
      boxShadow: {
        1: "var(--shadow-1)",
        2: "var(--shadow-2)",
        3: "var(--shadow-3)",
        sm: "var(--shadow-1)",
        DEFAULT: "var(--shadow-1)",
        md: "var(--shadow-2)",
        lg: "var(--shadow-2)",
        xl: "var(--shadow-3)",
        "2xl": "var(--shadow-3)",
      },
      transitionDuration: {
        DEFAULT: "var(--duration-fast)",
        fast: "var(--duration-fast)",
        base: "var(--duration-base)",
      },
      transitionTimingFunction: {
        DEFAULT: "var(--ease-out)",
        out: "var(--ease-out)",
      },
    },
  },
  plugins: [animate, typography],
};

export default config;
