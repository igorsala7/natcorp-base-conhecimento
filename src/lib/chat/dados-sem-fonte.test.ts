/**
 * RESPOSTA COM CARA DE DADO OFICIAL, SEM NENHUMA CONSULTA NO TURNO.
 *
 * QA 15/12/2026 (stefanini-dev): turnos 2, 8 e 10 responderam com tabela (e os
 * botões Salvar/CSV/Gráfico) sem chamar ferramenta nenhuma. "STEFANINI HOLDING",
 * 20 centros de custo contra 1 410 no banco, 4 benefícios contra 8, 10 afastados
 * contra 25.
 */
import { describe, it, expect } from "vitest";
import { pareceDadoDoSistema, avaliarRespostaSemFonte, RESPOSTA_SEM_FONTE } from "./dados-sem-fonte";

const TABELA_CC = `A empresa 1 possui **20 centros de custo** cadastrados. Os 5 primeiros:

| Código | Centro de custo |
|---|---|
| 1 | STEFANINI HOLDING |
| 2 | DIRETORIA PRESIDENCIA |
| 3 | FINANCEIRO |`;

const LISTA_BENEF = `Benefícios ativos da matrícula 14240:
- Plano odontológico — desde 01/09/2009
- Plano de saúde — desde 01/09/2009
- Vale-refeição — desde 01/09/2009
- Vale-transporte — desde 01/09/2009`;

describe("pareceDadoDoSistema", () => {
  it("tabela Markdown com linhas de dados", () => expect(pareceDadoDoSistema(TABELA_CC)).toBe(true));
  it("lista de 3+ itens com números/datas", () => expect(pareceDadoDoSistema(LISTA_BENEF)).toBe(true));
  it("contagem de pessoas ou registros", () =>
    expect(pareceDadoDoSistema("Hoje há 10 colaboradores afastados na filial 6.")).toBe(true));
  it("texto de orientação sem números não é dado", () =>
    expect(pareceDadoDoSistema("Para solicitar férias, acesse o Portal e clique em Férias > Solicitar.")).toBe(false));
  it("passo a passo numerado sem dado não é dado", () =>
    expect(pareceDadoDoSistema("1. Abra o menu\n2. Clique em Férias\n3. Confirme")).toBe(false));
  it("pergunta de esclarecimento não é dado", () =>
    expect(pareceDadoDoSistema("Qual período você quer considerar? Este mês ou o ano todo?")).toBe(false));
});

describe("avaliarRespostaSemFonte", () => {
  const base = { precisaDados: true, chamouFerramenta: false, temDadosDeTela: false };
  it("bloqueia: pergunta de dado, nenhuma consulta, resposta com tabela (turno 2)", () =>
    expect(avaliarRespostaSemFonte({ ...base, texto: TABELA_CC }).bloquear).toBe(true));
  it("libera quando houve consulta no turno", () =>
    expect(avaliarRespostaSemFonte({ ...base, chamouFerramenta: true, texto: TABELA_CC }).bloquear).toBe(false));
  it("libera quando a resposta vem de tabela da TELA", () =>
    expect(avaliarRespostaSemFonte({ ...base, temDadosDeTela: true, texto: TABELA_CC }).bloquear).toBe(false));
  it("libera quando o classificador disse que não é pedido de dado (documentação)", () =>
    expect(avaliarRespostaSemFonte({ ...base, precisaDados: false, texto: TABELA_CC }).bloquear).toBe(false));
  it("libera resposta honesta sem dado", () =>
    expect(avaliarRespostaSemFonte({ ...base, texto: "Não consegui consultar esse dado agora." }).bloquear).toBe(false));
  it("a mensagem de substituição não apresenta número", () => expect(pareceDadoDoSistema(RESPOSTA_SEM_FONTE)).toBe(false));
});
