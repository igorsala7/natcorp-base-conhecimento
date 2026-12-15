import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LinkCard, amostraDoCard } from "./link-card";
import { CARD_PADRAO, type ThemeCard } from "@/lib/portal/theme";

const card = (p: Partial<ThemeCard> = {}): ThemeCard => ({
  ...CARD_PADRAO,
  title: "Vídeos do Sistema",
  text: "Apresentação e treinamento",
  url: "https://natcorp-videoteca.netlify.app/",
  ...p,
});
const html = (p: Partial<ThemeCard> = {}) => renderToStaticMarkup(<LinkCard card={card(p)} />);

describe("LinkCard", () => {
  it("site externo abre em nova aba e avisa o leitor de tela", () => {
    const h = html();
    expect(h).toContain('target="_blank"');
    expect(h).toContain('rel="noopener noreferrer"');
    expect(h).toContain('aria-label="abre em nova aba"');
    expect(html({ url: "/docs/natcorp/folha" })).not.toContain("target=");
  });

  it("cor personalizada clara pinta o texto de escuro; escura, de branco", () => {
    // Amarelo claro: branco por cima reprovaria o AA, então o texto vira Tinta.
    expect(html({ style: "solid", color: "custom", customColor: "#f5d76e" })).toContain("color:var(--color-text)");
    expect(html({ style: "solid", color: "custom", customColor: "#123456" })).toContain("color:var(--color-bg)");
  });

  it("sublinhado e riscado juntos convivem no mesmo text-decoration", () => {
    const h = html({ titleFormat: ["bold", "italic", "underline", "strike"] });
    expect(h).toContain("font-weight:800");
    expect(h).toContain("font-style:italic");
    expect(h).toContain("text-decoration-line:underline line-through");
  });

  it("selo e botão de ação aparecem; com ação, a seta solta some", () => {
    const h = html({ badge: "Novo", cta: "Assistir agora" });
    expect(h).toContain("Novo");
    expect(h).toContain("Assistir agora");
    // Uma seta só (a da ação), não duas.
    expect(h.match(/abre em nova aba/g)).toHaveLength(1);
  });

  it("sem ícone não desenha a caixa do ícone; ícone do catálogo vale acima do antigo", () => {
    expect(html({ iconKey: "none" })).not.toContain("lucide-link2");
    expect(html({ iconKey: "rocket" })).toContain("lucide-rocket");
    expect(html({ iconKey: "chave-que-nao-existe" })).toContain("lucide-link");
  });

  it("imagem de fundo ganha véu e texto branco; no topo vira <img>", () => {
    const fundo = html({ imageUrl: "/storage/x.png", imagePlacement: "background", color: "custom", customColor: "#fff3b0" });
    expect(fundo).toContain("url(/storage/x.png)");
    expect(fundo).toContain("color:var(--color-bg)");
    // Cor clara no véu é trocada pela Tinta, senão o branco some.
    expect(fundo).not.toContain("#fff3b0 70%");
    expect(html({ imageUrl: "/storage/x.png", imagePlacement: "top" })).toContain('<img src="/storage/x.png"');
  });

  it("a amostra do editor segue o fundo escolhido", () => {
    expect(amostraDoCard(card({ style: "solid", color: "accent" }))).toEqual({ backgroundColor: "var(--color-accent)" });
    expect(amostraDoCard(card({ imageUrl: "/x.png", imagePlacement: "background" })).backgroundImage).toBe("url(/x.png)");
  });
});
