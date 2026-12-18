import { describe, it, expect } from "vitest";
import { semRemuneracao, campoDeRemuneracao, semSalario } from "./remuneracao";

/** Nomes reais do retorno de `candidatos_selecionados` (natcorp, 12/08/2026). */
describe("campoDeRemuneracao", () => {
  it("pega os nomes que a ORDS usa hoje", () => {
    for (const c of [
      "salario", "total_remuneracao", "remuneracao_variavel", "perc_beneficio_variavel",
      "salario_pretendido", "salario_ultima", "tipo_salario",
    ]) expect(campoDeRemuneracao(c)).toBe(true);
  });

  it("não confisca campo que só descreve a vaga", () => {
    for (const c of ["cargo", "cod_vaga", "ccusto", "filial", "status_candidato", "data_requisicao"])
      expect(campoDeRemuneracao(c)).toBe(false);
  });
});

describe("semRemuneracao", () => {
  it("limpa a lista dentro de items, preservando o resto", () => {
    const r = semRemuneracao({ items: [{ cargo: "ANALISTA", salario: 5000, total_remuneracao: 6200 }] });
    expect(r).toEqual({ items: [{ cargo: "ANALISTA" }] });
  });

  it("alcança qualquer profundidade — o formato do payload varia", () => {
    const r = semRemuneracao([{ vaga: { cargo: "DEV", remuneracao_variavel: 1 } }]);
    expect(r).toEqual([{ vaga: { cargo: "DEV" } }]);
  });

  it("não quebra com nulo, texto ou número", () => {
    expect(semRemuneracao(null)).toBeNull();
    expect(semRemuneracao("ok")).toBe("ok");
    expect(semRemuneracao(42)).toBe(42);
  });
});

describe("semSalario (usuário sem permissão de salário)", () => {
  it("tira salário, remuneração e FGTS do cadastro (caso lmsouza9, 17/12/2026)", () => {
    const r = semSalario({ items: [{ nome: "X", cargo: "Coordenador", salario: 0, remuneracao_variavel: 575.06, total_remuneracao: 14331.83, saldo_fgts: 9, maior_remuneracao: 1 }] });
    expect(r).toEqual({ items: [{ nome: "X", cargo: "Coordenador" }] });
  });

  it("na ferramenta de folha tira o valor das ocorrências", () => {
    const r = semSalario({ items: [{ data_ref: "2026-11", cod_ocorr: 1, dc_ocorr: "HORA EXTRA", valor: 120.5 }] }, "bi_hist_financeiro_agrupado");
    expect(r).toEqual({ items: [{ data_ref: "2026-11", cod_ocorr: 1, dc_ocorr: "HORA EXTRA" }] });
  });

  it("fora da folha só tira o valor da linha que fala de salário", () => {
    const r = semSalario({ items: [
      { data: "02/10/2026", fato: "ALTERAÇÃO SALARIAL", valor_fato: "14331,83" },
      { data: "01/03/2026", fato: "MUDANÇA DE CARGO", valor_fato: "ANALISTA" },
    ] }, "linha_tempo");
    expect(r).toEqual({ items: [
      { data: "02/10/2026", fato: "ALTERAÇÃO SALARIAL" },
      { data: "01/03/2026", fato: "MUDANÇA DE CARGO", valor_fato: "ANALISTA" },
    ] });
  });

  it("não mexe no que não é dinheiro", () => {
    const r = semSalario({ items: [{ cod_empresa: 27, ativos: 178, vagas_abertas: 3, saldo_dias: 30 }] }, "consultar_sql");
    expect(r).toEqual({ items: [{ cod_empresa: 27, ativos: 178, vagas_abertas: 3, saldo_dias: 30 }] });
  });
});
