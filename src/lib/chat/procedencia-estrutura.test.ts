/**
 * PROCEDÊNCIA DE CÓDIGO DE EMPRESA E FILIAL.
 *
 * QA 15/12/2026 (stefanini-dev): o modelo chutou `p_empresa=26` para a
 * Stefanini Data e Analytics (é a 27), `p_empresa=5` para a Orbitall Atendimento
 * (não existe; é a 20) e `p_empresa=31` para a W3haus (é a 43). A procedência de
 * matrícula não cobria empresa nem filial — e ignora números com menos de 3
 * dígitos, que é justamente o tamanho de um código de empresa.
 */
import { describe, it, expect } from "vitest";
import {
  tipoDeCodigoEstrutura,
  temProcedenciaEstrutura,
  recusaSemProcedenciaEstrutura,
  chavesDeEstruturaDosFatos,
  chavesDigitadas,
} from "./procedencia";

const vazio = { linhas: [], identidade: ["56949", "1", "SUPORTE"], texto: "" };

describe("tipoDeCodigoEstrutura", () => {
  it("reconhece empresa e filial nos nomes que as APIs usam", () => {
    for (const n of ["empresa", "p_empresa", "cod_empresa", "EMPRESA"]) expect(tipoDeCodigoEstrutura(n)).toBe("empresa");
    for (const n of ["filial", "p_filial", "cod_filial"]) expect(tipoDeCodigoEstrutura(n)).toBe("filial");
  });
  it("ignora os do usuário logado e o resto", () => {
    for (const n of ["p_empresa_user", "empresa_user", "matricula", "nome_empresa", "termo"]) expect(tipoDeCodigoEstrutura(n)).toBeNull();
  });
});

describe("temProcedenciaEstrutura", () => {
  it("BARRA o chute da W3haus (31), mesmo com 2 dígitos", () => {
    expect(temProcedenciaEstrutura("31", "empresa", { ...vazio, texto: "quem ta de ferias esse mes na w3haus?" })).toBe(false);
  });
  it("BARRA a empresa 5 inventada para a Orbitall", () => {
    expect(temProcedenciaEstrutura(5, "empresa", { ...vazio, texto: "e na Orbitall Atendimento la de Campina Grande?" })).toBe(false);
  });
  it("aceita o código que a pessoa digitou ('empresa 1', 'filial 5')", () => {
    const f = { ...vazio, identidade: [], texto: "ativos da filial 5 da empresa 1" };
    expect(temProcedenciaEstrutura("1", "empresa", f)).toBe(true);
    expect(temProcedenciaEstrutura("5", "filial", f)).toBe(true);
  });
  it("não confunde dígito dentro de outro número com o código", () => {
    expect(temProcedenciaEstrutura("4", "empresa", { ...vazio, identidade: [], texto: "matrícula 14240" })).toBe(false);
  });
  it("aceita a empresa da identidade de quem pergunta", () => {
    expect(temProcedenciaEstrutura("1", "empresa", vazio)).toBe(true);
  });
  it("aceita o código vindo de uma COLUNA de empresa de um resultado do turno", () => {
    const f = { ...vazio, identidade: [], linhas: [{ cod_empresa: 27, nome_empresa: "SCALA" }] };
    expect(temProcedenciaEstrutura("27", "empresa", f)).toBe(true);
  });
  it("NÃO aceita o número só porque aparece em coluna que não é de empresa (contagem, filial)", () => {
    const f = { ...vazio, identidade: [], linhas: [{ cod_filial: 31, total: 31 }] };
    expect(temProcedenciaEstrutura("31", "empresa", f)).toBe(false);
    expect(temProcedenciaEstrutura("31", "filial", f)).toBe(true);
  });
  it("aceita o que a conversa já fixou (fatos de chamadas bem-sucedidas)", () => {
    const f = { ...vazio, identidade: [], idsAnteriores: new Set(chavesDeEstruturaDosFatos([{ chave: "empresa", valor: "043" }])) };
    expect(temProcedenciaEstrutura("43", "empresa", f)).toBe(true);
    expect(temProcedenciaEstrutura("43", "filial", f)).toBe(false);
  });
  it("lista num campo: cada código precisa de procedência", () => {
    const f = { ...vazio, identidade: [], texto: "filiais 1 e 4" };
    expect(temProcedenciaEstrutura("1,4", "filial", f)).toBe(true);
    expect(temProcedenciaEstrutura("1,9", "filial", f)).toBe(false);
  });
});

describe("recusaSemProcedenciaEstrutura", () => {
  it("manda resolver o NOME pela ferramenta de estrutura, com nome/cidade", () => {
    const r = recusaSemProcedenciaEstrutura("p_empresa", "31", "empresa", ["estrutura_empresas"]);
    expect(r._recusado).toBe(true);
    expect(String(r._erro)).toMatch(/estrutura_empresas/);
    expect(String(r._erro)).toMatch(/nome/);
  });
  it("filial: sugere a busca por cidade", () => {
    const r = recusaSemProcedenciaEstrutura("p_filial", "9", "filial", ["estrutura_filiais"]);
    expect(String(r._erro)).toMatch(/cidade/);
  });
  it("sem ferramenta de estrutura no turno, manda perguntar", () => {
    const r = recusaSemProcedenciaEstrutura("p_empresa", "31", "empresa", []);
    expect(String(r._erro)).toMatch(/PERGUNTE|pergunte/);
  });
});

describe("revisão 2: o texto digitado só vale perto de 'empresa'/'filial' ou como resposta curta", () => {
  const sem = { linhas: [], identidade: [] as string[] };
  it("'w3haus' não fornece o 3; '15/12' não fornece 15 nem 12; 'top 10' não fornece 10", () => {
    expect(temProcedenciaEstrutura("3", "empresa", { ...sem, texto: "quem ta de ferias na w3haus?" })).toBe(false);
    expect(temProcedenciaEstrutura("12", "empresa", { ...sem, texto: "ferias ate 15/12" })).toBe(false);
    expect(temProcedenciaEstrutura("10", "empresa", { ...sem, texto: "top 10 cargos" })).toBe(false);
  });
  it("resposta curta a uma escolha ('a 20', '20') vale", () => {
    expect(temProcedenciaEstrutura("20", "empresa", { ...sem, texto: "a 20" })).toBe(true);
    expect(temProcedenciaEstrutura("20", "empresa", { ...sem, texto: "20" })).toBe(true);
  });
  it("o tipo do código digitado importa: 'filial 5' não fornece a EMPRESA 5", () => {
    expect(temProcedenciaEstrutura("5", "empresa", { ...sem, texto: "ativos da filial 5" })).toBe(false);
  });
  it("a identidade (empresa do usuário) não vale como FILIAL", () => {
    expect(temProcedenciaEstrutura("1", "filial", { linhas: [], identidade: ["1"], texto: "" })).toBe(false);
  });
  it("códigos digitados em mensagens ANTERIORES entram pelo conjunto de chaves", () => {
    const chaves = new Set(chavesDigitadas(["ativos da empresa 20", "e a filial 3?"]));
    expect(temProcedenciaEstrutura("20", "empresa", { ...sem, texto: "e os afastados?", idsAnteriores: chaves })).toBe(true);
    expect(temProcedenciaEstrutura("3", "filial", { ...sem, texto: "", idsAnteriores: chaves })).toBe(true);
  });
});
