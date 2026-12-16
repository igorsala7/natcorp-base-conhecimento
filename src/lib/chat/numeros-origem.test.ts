import { describe, expect, it } from "vitest";
import { numerosSemOrigem } from "./dados-sem-fonte";

describe("numerosSemOrigem (QA de repetição 16/12)", () => {
  it("tabela inventada: números fora do corpus", () => {
    const resp = "| Cargo | Qtd |\n|---|---|\n| ANALISTA | 38 |\n| DEV | 27 |\n\nTotal considerado: 178 colaboradores.";
    expect(numerosSemOrigem(resp, '{"quantidade":178,"cod_empresa":27}')).toEqual(["38"]);
  });
  it("números presentes na fonte passam, inclusive com milhar", () => {
    expect(numerosSemOrigem("São 4.395 pessoas em 12 filiais.", "total 4395 filiais 12")).toEqual([]);
  });
  it("datas, anos e um dígito ficam de fora", () => {
    expect(numerosSemOrigem("Admitida em 04/10/2017, há 9 anos, desde 2017.", "")).toEqual([]);
  });
});
