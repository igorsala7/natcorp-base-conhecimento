/**
 * QUEBRA CALCULADA SOBRE AMOSTRA (QA 15/12/2026, turnos 3 e 7).
 *
 * `tool_result` com total 354, `_amostra` 44: o total na resposta conferia, mas
 * o "top 10 cargos" (que ninguém pediu) foi contado sobre as 44 linhas e não
 * batia com o banco. A nota `_nota` da amostra já dizia "NUNCA conte pela
 * amostra" — e não bastou.
 */
import { describe, it, expect } from "vitest";
import { ehResultadoAmostra, ehAgregadora, removerQuebraSobreAmostra, temQuebraContada } from "./quebra-amostra";

const RESPOSTA_T3 = `A filial 5 (Porto Alegre) da empresa 1 tem **354 colaboradores ativos**.

**Top 10 cargos:**

| Cargo | Qtd |
|---|---|
| Analista de Suporte Jr | 18 |
| Analista de Sistemas Sr | 15 |
| Coordenador | 4 |

Quer que eu detalhe algum cargo?`;

const LISTA_T7 = `São **36 aniversariantes** em dezembro.

Top 5 cargos entre eles:
1. Analista de Suporte JR — 8
2. Analista de Suporte PL — 6
3. Analista de Sistemas — 4`;

describe("ehResultadoAmostra", () => {
  it("reconhece o retorno marcado como amostra", () => {
    expect(ehResultadoAmostra({ _dataset: "ds17", _total: 354, _amostra: 44, items: [] })).toEqual({ id: "ds17", total: 354, amostra: 44 });
  });
  it("completo ou não-objeto não é amostra", () => {
    expect(ehResultadoAmostra({ _dataset: "ds1", _total: 10, _completo: true })).toBeNull();
    expect(ehResultadoAmostra("x")).toBeNull();
  });
});

describe("ehAgregadora", () => {
  it("as ferramentas que operam sobre 100% do dataset", () => {
    for (const k of ["agrupar", "agregar_valores", "estatisticas", "consultar_registros"]) expect(ehAgregadora(k)).toBe(true);
    // A contagem do servidor (headcount, 15/12/2026) também cobre 100% dos registros.
    expect(ehAgregadora("consultar_quantidade_colaboradores")).toBe(true);
    expect(ehAgregadora("informacoes_pessoais_funcionais_resumido")).toBe(false);
  });
});

describe("temQuebraContada", () => {
  it("tabela de contagem por categoria (turno 3)", () => expect(temQuebraContada(RESPOSTA_T3)).toBe(true));
  it("lista 'categoria — número' (turno 7)", () => expect(temQuebraContada(LISTA_T7)).toBe(true));
  it("listagem de pessoas com matrícula NÃO é quebra contada", () =>
    expect(temQuebraContada("| Nome | Matrícula |\n|---|---|\n| ANA | 14240 |\n| JOÃO | 14241 |")).toBe(false));
  it("só o total não é quebra", () => expect(temQuebraContada("São 354 colaboradores ativos.")).toBe(false));
});

describe("removerQuebraSobreAmostra", () => {
  it("tira a tabela, mantém o total e explica", () => {
    const r = removerQuebraSobreAmostra(RESPOSTA_T3, { total: 354, amostra: 44 });
    expect(r.removeu).toBe(true);
    expect(r.texto).toContain("354 colaboradores ativos");
    expect(r.texto).not.toContain("Analista de Suporte Jr");
    expect(r.texto).toMatch(/amostra de 44 de 354/);
  });
  it("tira a lista do turno 7", () => {
    const r = removerQuebraSobreAmostra(LISTA_T7, { total: 354, amostra: 44 });
    expect(r.removeu).toBe(true);
    expect(r.texto).toContain("36 aniversariantes");
    expect(r.texto).not.toContain("Analista de Suporte PL");
  });
  it("sem quebra contada, não mexe", () => {
    const t = "São 354 colaboradores ativos.";
    expect(removerQuebraSobreAmostra(t, { total: 354, amostra: 44 })).toEqual({ texto: t, removeu: false });
  });
});

describe("revisão 2: listagens não são quebra", () => {
  it("lista 'nome — matrícula' sem título de quebra fica", () =>
    expect(temQuebraContada("Encontrei:\n- Maria Silva - 269084\n- João Souza — 12345\n- Ana Lima — 47")).toBe(false));
  it("tabela de registros com 'Total de horas' e várias colunas fica", () =>
    expect(temQuebraContada("| Nome | Matrícula | Admissão | Total de horas |\n|---|---|---|---|\n| A | 1 | 2020 | 10 |\n| B | 2 | 2021 | 12 |")).toBe(false));
  it("cabeçalho com a palavra 'no' não é coluna de contagem", () =>
    expect(temQuebraContada("| Admitidos no mês | Cargo |\n|---|---|\n| JOÃO | Analista |\n| ANA | Gerente |")).toBe(false));
  it("lista com unidade, mesmo sem título, é quebra", () =>
    expect(temQuebraContada("- Analista: 18 colaboradores\n- Gerente: 4 colaboradores\n- Diretor: 2 colaboradores")).toBe(true));
});
