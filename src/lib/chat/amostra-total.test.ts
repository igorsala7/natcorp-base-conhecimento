import { describe, expect, it } from "vitest";
import { tratouAmostraComoTotal } from "./quebra-amostra";

const A = { id: "ds13", total: 195, amostra: 46 };
describe("tratouAmostraComoTotal (A5)", () => {
  it("'os únicos são 2' sobre amostra = tratou como total", () => {
    expect(tratouAmostraComoTotal("Os únicos aniversariantes de dezembro são Ana e Bruno.", A)).toBe(true);
    expect(tratouAmostraComoTotal("Nenhum colaborador da W3haus está de férias.", A)).toBe(true);
  });
  it("declara parcial e cita o total = ok", () => {
    expect(tratouAmostraComoTotal("A empresa tem 195 colaboradores; abaixo, uma amostra dos primeiros 46.", A)).toBe(false);
  });
  it("cita o total mas afirma sobre a amostra = tratou como total", () => {
    expect(tratouAmostraComoTotal("Dos 195, só 2 fazem aniversário.", A)).toBe(true);
  });
  it("total com milhar em pt-BR", () => {
    expect(tratouAmostraComoTotal("São 4.395 registros; mostro só uma amostra.", { total: 4395, amostra: 50 })).toBe(false);
  });

  it("respostas certas não disparam (revisão 16/12)", () => {
    expect(tratouAmostraComoTotal("A W3haus tem 195 colaboradores ativos e afastados.", A)).toBe(false);
    expect(tratouAmostraComoTotal("Pronto! Gerei a planilha com os 195 colaboradores.", A)).toBe(false);
    expect(tratouAmostraComoTotal("O cargo da Juliana é Analista Administrativo Pleno.", A)).toBe(false);
  });
  it("lista tirada da amostra dispara", () => {
    expect(tratouAmostraComoTotal("Aniversariantes:\n- Ana (03/12)\n- Bruno (20/12)", A)).toBe(true);
  });
});
