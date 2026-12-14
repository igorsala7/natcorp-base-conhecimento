import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  // Botão do APEX v2 e do site: raio 8, 14px/600, a curva da marca. Gradiente
  // NUNCA em botão (regra do manual): o primário é Roxo sólido.
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-base ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // Hover em Azul Profundo com a sombra roxa difusa, como no APEX.
        primary:
          "bg-primary text-primary-fg shadow-[0_1px_2px_rgb(27_18_56/0.12)] hover:bg-primary-hover hover:shadow-[0_12px_28px_-10px_rgb(81_28_118/0.55)] active:translate-y-px",
        // Outline do catálogo: superfície branca, texto discreto, e o hover
        // "acende" a marca (borda + texto roxos) em vez de escurecer o fundo.
        // O `text-xs` saiu daqui: fixo na variante, ele vencia o `size` e um
        // `size="lg"` secundário vinha com letra de 12px. Agora o tamanho manda,
        // e `sm` continua entregando o 12px do catálogo.
        secondary:
          "gap-1.5 border border-primary/35 bg-surface text-primary hover:border-primary/60 hover:bg-surface-2",
        /* Outline de alerta (ex.: Despublicar). Em token: eram nove classes
           cruas com `dark:` à mão, e o `hover` escurecia trocando de degrau da
           escala — o que não existe num token. `brightness-95` faz o mesmo em
           qualquer tema, sem uma segunda cor para manter em sincronia. */
        warning:
          "gap-1.5 border border-warning-line bg-warning-soft text-warning hover:brightness-95",
        ghost: "text-text-muted hover:bg-surface-2 hover:text-text",
        accent: "bg-accent text-accent-fg shadow-1 hover:brightness-95",
        danger: "bg-danger text-danger-on shadow-1 hover:brightness-90",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-[18px]",
        lg: "h-11 px-6",
        // Botão de ícone do catálogo: 32×32, svg 16px (herdado da base).
        icon: "size-8",
      },
    },
    compoundVariants: [
      // Outline no tamanho padrão segue o catálogo à risca: px-3 py-2 text-xs.
      // Botão de ícone destrutivo é sutil: cor só aparece no hover.
      {
        variant: "danger",
        size: "icon",
        class:
          "bg-transparent text-text-muted shadow-none hover:bg-danger-soft hover:text-danger hover:shadow-none",
      },
    ],
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /**
   * Ação em curso. Desabilita, anuncia `aria-busy` e troca o ícone-líder pelo
   * giro — sem ADICIONAR um segundo ícone, que faria o botão crescer.
   *
   * Existe porque a alternativa era o que o produto tinha: 33 `animate-spin`
   * montados à mão, cada um com seu tamanho e sua posição, e o overlay
   * bloqueante de tela cheia usado para coisas que cabiam num botão. Feedback
   * de ação pertence ao controle que a disparou.
   */
  loading?: boolean;
  /** Texto durante a espera. Sem isto, o rótulo permanece — que é o certo para
   *  botão curto ("Salvar"), mas mente em ação longa ("Publicar" → "Publicando…"). */
  loadingLabel?: string;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, loadingLabel, children, disabled, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    // `asChild` delega a marcação ao filho — injetar o spinner ali quebraria o
    // Slot (que exige um único filho). Nesse modo o loading só desabilita.
    const conteudo =
      loading && !asChild ? (
        <>
          {/* aria-hidden: quem anuncia a espera é o aria-busy do botão, não o ícone. */}
          <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {loadingLabel ?? children}
        </>
      ) : (
        children
      );
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        data-carregando={loading || undefined}
        {...props}
      >
        {conteudo}
      </Comp>
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
