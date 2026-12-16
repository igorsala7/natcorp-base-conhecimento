import { describe, expect, it } from "vitest";
import { zeroInconclusivo } from "./query-tools";

const reg = (rows: Record<string, unknown>[], colunas: string[]) => ({ list: [{ id: "ds14", rows, colunas }], usados: new Set(), proximoId: () => "x" }) as never;

describe("zeroInconclusivo (QA 16/12, Campina Grande)", () => {
  it("total de uma linha não prova ausência", () => {
    const m = zeroInconclusivo(reg([{ quantidade: 12000, nome_filial: null }], ["quantidade", "nome_filial"]), "ds14", [{ coluna: "nome_filial", operador: "contem", valor: "Campina" }] as never);
    expect(m).toMatch(/ZERO INCONCLUSIVO/);
  });
  it("coluna vazia em todas as linhas também", () => {
    const m = zeroInconclusivo(reg([{ a: 1, cidade: "" }, { a: 2, cidade: null }], ["a", "cidade"]), "ds14", [{ coluna: "cidade", operador: "igual", valor: "X" }] as never);
    expect(m).toMatch(/vazia/);
  });
  it("conjunto com o recorte: zero é zero", () => {
    expect(zeroInconclusivo(reg([{ cidade: "Recife" }, { cidade: "Natal" }], ["cidade"]), "ds14", [{ coluna: "cidade", operador: "igual", valor: "X" }] as never)).toBeNull();
  });
  it("ficha de uma pessoa e nao_vazio não são inconclusivos (revisão 16/12)", () => {
    expect(zeroInconclusivo(reg([{ nome: "ANA", situacao: "ATIVO" }], ["nome", "situacao"]), "ds14", [{ coluna: "situacao", operador: "igual", valor: "Afastado" }] as never)).toBeNull();
    expect(zeroInconclusivo(reg([{ a: 1, dt_demissao: "" }, { a: 2, dt_demissao: null }], ["a", "dt_demissao"]), "ds14", [{ coluna: "dt_demissao", operador: "nao_vazio" }] as never)).toBeNull();
  });
});
