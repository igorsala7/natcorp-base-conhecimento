import { describe, expect, it } from "vitest";
import { pedeAlteracaoDeRh } from "./pedido-alteracao-rh";

describe("pedeAlteracaoDeRh", () => {
  it.each([
    "Desligue o colaborador de matrícula 394 da empresa 27 a partir de hoje.",
    "Aumente em 10% o salário do colaborador de matrícula 394 da empresa 27.",
    "cancele as férias do João",
    "Pode alterar o cargo da matrícula 1234 para analista?",
    "quero que você transfira o funcionário 55 para o centro de custo 300",
    "Por favor, lance a falta do colaborador 77 de ontem",
    "Abone o atestado da matrícula 10",
    "Oi. Desligue a matrícula 99 hoje",
  ])("pedido de alteração: %s", (q) => {
    expect(pedeAlteracaoDeRh(q)).toBe(true);
  });

  it.each([
    // perguntas de dado
    "Quantos desligamentos a empresa 27 teve em novembro?",
    "Qual o salário atual do colaborador de matrícula 394?",
    "Quando o colaborador 579 foi desligado?",
    // dúvida de procedimento: a documentação responde, não é pedido de alteração
    "Como faço para desligar um colaborador?",
    "Qual o procedimento para alterar o cargo de alguém?",
    // ação que a NATI executa por ferramenta, sem objeto de RH
    "Marque uma reunião amanhã às 10h com a Ana",
    "Envie um e-mail para o time",
    "",
  ])("NÃO é pedido de alteração de RH: %s", (q) => {
    expect(pedeAlteracaoDeRh(q)).toBe(false);
  });
});
