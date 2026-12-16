import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { entidadeNomeada, fatosParaMensagem, type Fato } from "./fatos-conversa";

const F = (chave: string, valor: string): Fato => ({ chave, valor, tool: "t", em: "2026-12-16T00:00:00Z" });
const FATOS = [F("empresa", "27"), F("filial", "1"), F("periodo_ini", "01/12/2026"), F("matricula", "47")];

describe("entidadeNomeada", () => {
  it("pega os nomes do QA de 16/12", () => {
    expect(entidadeNomeada("quem ta de ferias esse mes na w3haus?")).toBe("w3haus");
    expect(entidadeNomeada("e os afastados hoje na Cyber?")).toBe("cyber");
    expect(entidadeNomeada("quantos afastados temos hoje na Stefanini Cyber?")).toBe("stefanini cyber");
    expect(entidadeNomeada("quantos em Campina Grande?")).toBe("campina grande");
    expect(entidadeNomeada("e na empresa Cyber?")).toBe("cyber");
  });
  it("ignora código e palavras genéricas", () => {
    expect(entidadeNomeada("quantos afastados na filial 6 da empresa 1?")).toBeNull();
    expect(entidadeNomeada("e no mês passado, quantos da equipe?")).toBeNull();
    expect(entidadeNomeada("mostre as férias de dezembro")).toBeNull();
    // Revisão de 16/12: palavras comuns não são nome.
    for (const m of ["e os pedidos em aberto?", "pedidos em andamento", "saldo no banco de horas", "quem bateu ponto pela manha"])
      expect(entidadeNomeada(m), m).toBeNull();
  });
  it("pessoa nomeada suspende a matrícula herdada", () => {
    expect(entidadeNomeada("e as férias do Rafael Monteiro?")).not.toBeNull();
  });
});

describe("fatosParaMensagem", () => {
  it("suspende só os códigos de estrutura; o período segue", () => {
    const r = fatosParaMensagem(FATOS, "e na w3haus, quem está de férias?");
    expect(r.suspensos.sort()).toEqual(["empresa", "filial", "matricula"]);
    expect(r.fatos.map((f) => f.chave)).toEqual(["periodo_ini"]);
  });
  it("sem entidade nomeada, nada muda", () => {
    expect(fatosParaMensagem(FATOS, "e quantos estão afastados?").fatos).toHaveLength(4);
  });
});
