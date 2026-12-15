import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
// A busca do portal importa a server action, que cria o cliente Supabase ao
// carregar e exige as variáveis de ambiente. Aqui só interessa o HTML.
vi.mock("@/app/(portal)/actions", () => ({ searchPortal: vi.fn() }));

import { SpaceHomeView, type DadosHome } from "./space-home";
import { resolveTheme } from "@/lib/portal/theme";

const dados: DadosHome = {
  spaceName: "Natcorp",
  spaceSlug: "natcorp",
  categorias: [{ id: "c1", title: "Folha", href: "/docs/natcorp/folha" } as DadosHome["categorias"][number]],
  artigosSoltos: [],
  recentes: [],
};

/** Posição de cada marcador no HTML: a ordem na tela é a ordem no texto. */
const ordem = (html: string, ...marcas: [string, string, string, string]) =>
  marcas.map((m) => html.indexOf(m)) as [number, number, number, number];

describe("SpaceHomeView: cards com posição própria", () => {
  const tema = resolveTheme({
    home: {
      cards: [
        { title: "Card-topo", url: "/a", position: "start" },
        { title: "Card-grupo", url: "/b" },
        { title: "Card-pos-categorias", url: "/c", position: "categories", style: "solid" },
      ],
    },
  });

  it("cada card sai no ponto escolhido", () => {
    const html = renderToStaticMarkup(<SpaceHomeView tema={tema} dados={dados} />);
    const [topo, grupo, categorias, posCategorias] = ordem(
      html, "Card-topo", "Card-grupo", "Categorias", "Card-pos-categorias",
    );
    expect(topo).toBeGreaterThanOrEqual(0);
    expect(topo).toBeLessThan(grupo);
    // O grupo segue a região "cards", que nasce antes de Categorias.
    expect(grupo).toBeLessThan(categorias);
    expect(posCategorias).toBeGreaterThan(categorias);
    // Cada card aparece uma vez só.
    expect(html.split("Card-pos-categorias").length - 1).toBe(1);
  });

  it("desligar a região de cards esconde todos, inclusive os posicionados", () => {
    const desligada = resolveTheme({
      home: {
        cards: [{ title: "Card-topo", url: "/a", position: "start" }],
        regions: [{ key: "cards", enabled: false }],
      },
    });
    const html = renderToStaticMarkup(<SpaceHomeView tema={desligada} dados={dados} />);
    expect(html).not.toContain("Card-topo");
  });
});
