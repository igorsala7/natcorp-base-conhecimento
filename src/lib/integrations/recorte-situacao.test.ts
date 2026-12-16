import { describe, expect, it } from "vitest";
import { anotarRecorteSituacao } from "./recorte-situacao";

describe("anotarRecorteSituacao (A9)", () => {
  it("A = ativos e afastados", () => {
    const r = anotarRecorteSituacao({ items: [] }, { p_situacao: "A" }, [{ nome: "p_situacao", descricao: "A - Ativos e Afastados, D - Desligados" }]) as unknown as Record<string, string>;
    expect(r._situacao_considerada).toMatch(/ATIVOS E AFASTADOS/);
  });
  it("sem filtro de situação, ou erro, passa igual", () => {
    const d = { items: [] };
    expect(anotarRecorteSituacao(d, { p_empresa: "1" })).toBe(d);
    const e = { erro: "x" };
    expect(anotarRecorteSituacao(e, { p_situacao: "A" })).toBe(e);
  });
  it("'situacao' de outra ferramenta não é rotulada", () => {
    const d = { items: [] };
    expect(anotarRecorteSituacao(d, { situacao: "A" }, [{ nome: "situacao", descricao: "Situação do procedimento" }])).toBe(d);
  });
});
