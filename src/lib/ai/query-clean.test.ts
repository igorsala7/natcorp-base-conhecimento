import { describe, it, expect } from "vitest";
import { limparConsulta, preservarNumeros } from "./query-clean";

describe("preservarNumeros — a reescrita não perde o filtro (QA 18/12)", () => {
  it("devolve o número da empresa que a reescrita tirou", () => {
    expect(preservarNumeros("quantidade de colaboradores ativos empresa", "quantos ativos na empresa 20?"))
      .toBe("quantidade de colaboradores ativos empresa 20");
  });
  it("não duplica o que já está", () => {
    expect(preservarNumeros("salário matrícula 13 empresa 20", "qual o salário da 13 da empresa 20")).toBe("salário matrícula 13 empresa 20");
  });
  it("não confunde 2 com 20", () => {
    expect(preservarNumeros("ativos empresa 20", "ativos da empresa 2")).toBe("ativos empresa 20 2");
  });
  it("datas inteiras voltam", () => {
    expect(preservarNumeros("faltas no mês", "faltas em 11/2026")).toBe("faltas no mês 11/2026");
  });
  it("sem número no original não mexe", () => {
    expect(limparConsulta("Consulta: férias vencidas", "ferias vencidas?")).toBe("férias vencidas");
  });
});
