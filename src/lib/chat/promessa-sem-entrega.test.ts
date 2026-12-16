import { describe, expect, it } from "vitest";
import { terminaEmPromessa } from "./promessa-sem-entrega";

describe("terminaEmPromessa", () => {
  it("pega o caso real de 14/12: termina pedindo para aguardar", () => {
    const t = "Entendi, você quer os colaboradores sem reajuste desde 2015.\n\nVou refazer a busca considerando os 65 da equipe. Aguarde um momento, por favor.";
    expect(terminaEmPromessa(t).promessa).toBe(true);
  });

  it("pega anúncio em primeira pessoa no fim", () => {
    expect(terminaEmPromessa("Certo. Vou consultar as férias da empresa 43 agora.").promessa).toBe(true);
    expect(terminaEmPromessa("Estou buscando os dados no cadastro.").promessa).toBe(true);
    expect(terminaEmPromessa("Já te trago o resultado.").promessa).toBe(true);
  });

  it("não pega promessa condicional: a vez volta para a pessoa", () => {
    expect(terminaEmPromessa("Assim que confirmar, vou buscar o histórico salarial deles.").promessa).toBe(false);
    expect(terminaEmPromessa("Se quiser, vou buscar também os desligados.").promessa).toBe(false);
    expect(terminaEmPromessa("Quer que eu consulte as férias dele?").promessa).toBe(false);
  });

  it("não pega resposta que anunciou e ENTREGOU", () => {
    const t = "Vou verificar o cadastro.\n\nA empresa 26 tem 132 pessoas e nenhuma afastada hoje.";
    expect(terminaEmPromessa(t).promessa).toBe(false);
  });

  it("não pega orientação ao usuário sobre um processo externo", () => {
    // Caso real de 19/11: "aguarde o fechamento" é processo de fora, não promessa do agente.
    const t = "Se o mês de novembro ainda não foi fechado pela empresa, o documento pode não estar liberado. Nesse caso, aguarde o fechamento.";
    expect(terminaEmPromessa(t).promessa).toBe(false);
  });

  it("texto vazio não é promessa", () => {
    expect(terminaEmPromessa("").promessa).toBe(false);
  });

  it("orientação legítima de RH não é promessa (revisão de 16/12)", () => {
    for (const t of [
      "A tolerância de atraso é de um minuto por marcação.",
      "Depois de enviar o atestado, aguarde 48 horas para a análise.",
      "Após o envio, aguarde seu gestor aprovar no portal.",
      "Não vou consultar dados de outra pessoa sem permissão.",
      "O sistema, em um momento oportuno, retorna.",
      "Seu saldo é de 12 horas.\n\nEstou à disposição.",
    ]) expect(terminaEmPromessa(t).promessa, t).toBe(false);
  });

  it("espera no fim de frase com vírgula", () => {
    expect(terminaEmPromessa("Vou refazer a busca com os 65 da equipe, aguarde um momento.").promessa).toBe(true);
  });
});
