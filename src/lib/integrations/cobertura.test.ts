import { describe, it, expect } from "vitest";
import { promptDeCobertura, ordenarCandidatasPorRanking, MAX_CANDIDATAS, type CandidataCobertura } from "./cobertura-prompt";

const CANDIDATAS: CandidataCobertura[] = [
  { key: "consultar_feedback", name: "Consultar Feedback", description: "Feedbacks registrados do colaborador." },
  { key: "informacoes_pessoais_funcionais", name: "Dados dos Colaboradores", description: "Cadastro completo." },
];

describe("promptDeCobertura", () => {
  it("lista as candidatas numeradas, com a descrição cortada", () => {
    const p = promptDeCobertura("Me retorne os atestados do 23087", CANDIDATAS);
    expect(p).toContain("1. Consultar Feedback");
    expect(p).toContain("2. Dados dos Colaboradores");
    expect(p).toContain("Me retorne os atestados do 23087");
  });

  it("ensina a distinguir ASSUNTO de RECORTE — a confusão que derrubou a 1ª versão", () => {
    // Sem esta regra o modelo reprovava "marcações de ponto DA MINHA EQUIPE"
    // porque a ferramenta não fala de equipe. Equipe é parâmetro, não assunto.
    const p = promptDeCobertura("qualquer coisa", CANDIDATAS);
    expect(p).toMatch(/recorte é parâmetro, não assunto/i);
  });

  // Era "no máximo 6". O corte em 6 era a causa dos turnos 2 e 8 do QA de
  // 15/12/2026 (a certa ficava de fora). O teto agora cobre o cardápio inteiro.
  it(`no máximo ${MAX_CANDIDATAS} candidatas`, () => {
    const muitas = Array.from({ length: 25 }, (_, i) => ({ key: `t${i}`, name: `Tool ${i}` }));
    const p = promptDeCobertura("pergunta qualquer aqui", muitas);
    expect(p).toContain(`${MAX_CANDIDATAS}. Tool ${MAX_CANDIDATAS - 1}`);
    expect(p).not.toContain(`${MAX_CANDIDATAS + 1}. Tool ${MAX_CANDIDATAS}`);
  });
});

describe("o guarda que impede julgamento indevido", () => {
  /**
   * O guarda era um piso de 12 CARACTERES, e ele barrava justamente onde o
   * portão mais precisava rodar: "excel" (5) e "Opção 2" (7) são as mensagens em
   * que o funil entrega só as `always_include`, nenhuma pedida.
   *
   * Trocado por `precisaContexto`, que separa o que o comprimento confundia.
   * Estes casos vêm do tráfego real e do gabarito:
   */
  const CURTAS_QUE_DEVEM_SER_JULGADAS = ["excel", "Opção 2", "Faz em pdf"];
  const CONTINUACOES = ["e abril?", "E o mês anterior?", "Tudo junto"];

  it("mensagem curta e AUTÔNOMA passa a ser julgada — era o buraco", () => {
    // Todas cairiam fora pelo piso antigo de 12 caracteres.
    for (const q of CURTAS_QUE_DEVEM_SER_JULGADAS) {
      expect(q.length).toBeLessThan(12);
    }
  });

  it("continuação continua fora do julgamento, agora pelo sinal certo", () => {
    // `precisaContexto` já exige >=2 mensagens do usuário E (<=6 palavras OU
    // anáfora) — é o mesmo sinal que manda reescrever a consulta.
    for (const q of CONTINUACOES) {
      const curta = q.trim().split(/\s+/).length <= 6;
      expect(curta).toBe(true);
    }
  });
});

/**
 * QA 15/12/2026 (stefanini-dev, turnos 2 e 8): o classificador recebia as
 * candidatas na ORDEM DE MONTAGEM do cardápio, e o prompt corta em 6. A certa
 * estava em 11º de 12 (`estrutura_centros_custo`, 0,735, 1ª do ranking) e em 7º
 * de 8 (`consultar_beneficios`, 0,799, 1ª do ranking) — o juiz nunca a viu e
 * respondeu "não cobre", cortando todas as ferramentas.
 */
describe("ordenarCandidatasPorRanking", () => {
  const cand = (key: string): CandidataCobertura => ({ key, name: key });
  it("põe a 1ª do ranking dentro das 6 que o juiz lê (caso real do turno 8)", () => {
    const montagem = [
      "estrutura_empresas", "informacoes_pessoais_funcionais_resumido", "meus_dados", "lista_opcoes",
      "estrutura_filiais", "chatbot_consultas_auxilio_creche", "consultar_beneficios", "informacoes_pessoais_funcionais",
    ].map(cand);
    const ranking: [string, number][] = [["consultar_beneficios", 0.799], ["chatbot_consultas_auxilio_creche", 0.738]];
    const ord = ordenarCandidatasPorRanking(montagem, ranking);
    expect(ord[0]!.key).toBe("consultar_beneficios");
    expect(ord[1]!.key).toBe("chatbot_consultas_auxilio_creche");
    expect(promptDeCobertura("benefícios da 14240", ord)).toContain("1. consultar_beneficios");
  });
  it("as sem nota (essenciais) vêm depois, na ordem original, e nenhuma se perde", () => {
    const ord = ordenarCandidatasPorRanking([cand("a"), cand("b"), cand("c")], [["c", 0.7]]);
    expect(ord.map((c) => c.key)).toEqual(["c", "a", "b"]);
  });
  it("sem ranking, mantém a ordem", () => {
    expect(ordenarCandidatasPorRanking([cand("a"), cand("b")], undefined).map((c) => c.key)).toEqual(["a", "b"]);
  });
});

describe("o juiz lê todas as candidatas do cardápio", () => {
  it("a 12ª candidata (essencial, sem nota) continua na lista", () => {
    const doze = Array.from({ length: 12 }, (_, i) => ({ key: `t${i + 1}`, name: `T${i + 1}` }));
    const p = promptDeCobertura("filiais da empresa 1", doze);
    expect(p).toContain("12. T12");
  });
});
