import { describe, expect, it } from "vitest";
import { dadosSaoDeOutraPessoa, perguntaSobreOutraPessoa } from "./titular";
import { blocoMeusDadosTerceiro } from "./meus-dados";

const EU = { nome: "Maria Souza Lima", matricula: "90001" };

describe("perguntaSobreOutraPessoa", () => {
  it("nome de outra pessoa na pergunta", () => {
    expect(perguntaSobreOutraPessoa("Me dá o resumo da Juliana Prado: cargo e CC", EU)).toBe(true);
  });
  it("o próprio nome não conta", () => {
    expect(perguntaSobreOutraPessoa("Qual o centro de custo da Maria Souza?", EU)).toBe(false);
  });
  it("matrícula diferente da do usuário", () => {
    expect(perguntaSobreOutraPessoa("dados funcionais da matrícula 70002 da empresa 1", EU)).toBe(true);
    expect(perguntaSobreOutraPessoa("e a matrícula 090001?", EU)).toBe(false);
  });
  it("termos de RH capitalizados e primeira pessoa não disparam (revisão 16/12)", () => {
    for (const q of ["Qual meu saldo no Banco de Horas?", "Como peço Vale Transporte?", "qual meu cargo na Stefanini Brasil?", "saldo do Banco de Horas"])
      expect(perguntaSobreOutraPessoa(q, EU), q).toBe(false);
    expect(perguntaSobreOutraPessoa("o Rafael Monteiro tem ferias vencidas?", EU)).toBe(false); // sem posse: fica com o 2º sinal
    expect(perguntaSobreOutraPessoa("férias vencidas do Rafael Monteiro", EU)).toBe(true);
  });
  it("pergunta sobre si mesmo ou ampla não dispara", () => {
    expect(perguntaSobreOutraPessoa("qual meu cargo?", EU)).toBe(false);
    expect(perguntaSobreOutraPessoa("quantas pessoas trabalham na empresa 27?", EU)).toBe(false);
  });
});

describe("dadosSaoDeOutraPessoa", () => {
  it("consulta pontual de outra pessoa", () => {
    expect(dadosSaoDeOutraPessoa({ items: [{ nome: "JULIANA PRADO ALVES" }] }, EU)).toBe(true);
  });
  it("o próprio usuário no retorno", () => {
    expect(dadosSaoDeOutraPessoa({ items: [{ nome: "MARIA SOUZA LIMA" }] }, EU)).toBe(false);
  });
  it("lista grande (equipe) não dispara", () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ nome: `PESSOA NUMERO ${i}` }));
    expect(dadosSaoDeOutraPessoa({ items }, EU)).toBe(false);
  });
});

describe("blocoMeusDadosTerceiro", () => {
  it("leva só a identidade, nenhum campo de cadastro", () => {
    const b = blocoMeusDadosTerceiro([
      { rotulo: "Nome", valor: "Maria Souza Lima" },
      { rotulo: "Matrícula", valor: "90001" },
      { rotulo: "Cargo", valor: "Analista DP Jr" },
      { rotulo: "Centro de custo", valor: "108" },
    ]);
    expect(b).toContain("Maria Souza Lima");
    expect(b).not.toContain("Analista DP Jr");
    expect(b).not.toContain(": 108");
  });
});

import { conferirTitular } from "./titular";
describe("conferirTitular — A7 (QA 16/12)", () => {
  it("pergunta expandida com 'Situação' não acusa divergência com a pessoa certa", () => {
    const r = conferirTitular("Situação Rafael Monteiro férias vencidas", { items: [{ nome: "RAFAEL MONTEIRO DE ALMEIDA COSTA" }] });
    expect(r).toBeNull();
  });
  it("pessoa errada continua acusando", () => {
    expect(conferirTitular("férias do Tony Oliveira", { items: [{ nome: "SIDNEI CARVALHO" }] })).not.toBeNull();
  });
});
