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

import { contagensSemOrigem } from "./dados-sem-fonte";
describe("contagensSemOrigem (Campina Grande, 16/12)", () => {
  it("'20 colaboradores' sem 20 no resultado", () => {
    expect(contagensSemOrigem("Temos 20 colaboradores em Campina Grande.", '[{"quantidade":178,"cod_empresa":27}]')).toEqual(["20"]);
  });
  it("contagem que veio da ferramenta passa, com milhar", () => {
    expect(contagensSemOrigem("São 3.430 colaboradores no total.", '{"valor":3430}')).toEqual([]);
    expect(contagensSemOrigem("Total: 178", '{"quantidade":178}')).toEqual([]);
  });
});

import { camposSemOrigem } from "./dados-sem-fonte";
describe("camposSemOrigem (A1 de verdade, 16/12)", () => {
  const CORPUS = '{"nome_cargo":"Analista Administrativo Pl","cod_ccusto":1449,"nome_ccusto":"Contratos Fornecedores","dt_admissao":"2009-09-01T03:00:00Z"}';
  const HOJE = new Date(2026, 11, 16);
  it("cargo, CC e admissão do usuário logado são pegos", () => {
    const r = camposSemOrigem("Cargo: Analista de Departamento Pessoal Jr\nCentro de Custo: DP – Departamento Pessoal\nData de admissão: 10/05/2023", CORPUS, HOJE);
    expect(r).toContain("Cargo: Analista de Departamento Pessoal Jr");
    expect(r).toContain("10/05/2023");
  });
  it("os campos certos passam, em linha ou tabela", () => {
    expect(camposSemOrigem("**Cargo:** Analista Administrativo Pl\n| Centro de custo | 1449 – Contratos Fornecedores |\nAdmissão: 01/09/2009 (17 anos)", CORPUS, HOJE)).toEqual([]);
  });
});

import { alegaConsulta } from "./dados-sem-fonte";
describe("alegaConsulta", () => {
  it("pega a alegação do QA", () => {
    expect(alegaConsulta('Não consegui localizar a empresa "W3haus" no seu escopo — o sistema retornou vazio para esse nome.')).toBe(true);
    expect(alegaConsulta("Consultei o cadastro e ela está ativa.")).toBe(true);
  });
  it("pergunta de esclarecimento não é alegação", () => {
    expect(alegaConsulta("Você quer ativos e afastados, ou só ativos?")).toBe(false);
  });
});

describe("decimal e percentual (turnover inventado, 16/12)", () => {
  it("33,6% não é validado por 33", () => {
    expect(numerosSemOrigem("O turnover foi de 33,6%.", "quadro 33 pessoas")).toEqual(["33,6"]);
    expect(numerosSemOrigem("O turnover foi de 33,6%.", '{"turnover":33.6}')).toEqual([]);
  });
});
