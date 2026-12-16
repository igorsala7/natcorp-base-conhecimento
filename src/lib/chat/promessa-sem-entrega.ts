/**
 * A RESPOSTA TERMINOU NUMA PROMESSA — "Aguarde um momento", "vou buscar…".
 *
 * O chat é pergunta → resposta. Não existe "depois": quando o turno fecha, nada
 * continua rodando, e a próxima mensagem do agente só nasce de uma nova mensagem
 * da pessoa. Uma resposta que acaba em "aguarde" é, portanto, um FALSO POSITIVO
 * de trabalho em andamento — a pessoa espera um resultado que nunca vem.
 *
 * Medido em 14/12/2026 (NATCORP, painel PO): o turno "Mas você trouxe um
 * resultado diferente…" fechou com "Aguarde um momento, por favor." — zero
 * chamadas de ferramenta, `parou_por_teto: false`. O modelo encerrou o passo
 * com texto em vez de chamar a ferramenta que acabara de anunciar.
 *
 * A rede de segurança que já existia só pegava resposta VAZIA. Esta pega a
 * resposta que existe mas termina prometendo — e a rota converte a promessa em
 * entrega com UMA passada extra, no mesmo balão.
 *
 * Puro e sem IO.
 */

/**
 * Só a ÚLTIMA frase conta, e a promessa tem de ser a frase inteira (ou o seu
 * fim). A revisão de 16/12 mostrou o custo de casar no meio: "a tolerância é de
 * um minuto", "aguarde 48 horas para a análise", "aguarde seu gestor aprovar",
 * "não vou consultar dados de outra pessoa" — todas orientação correta, todas
 * disparando uma segunda resposta paga colada embaixo.
 */
const VERBOS =
  "consultar|buscar|verificar|levantar|checar|puxar|pesquisar|analisar|procurar|trazer|calcular|refazer|conferir|reprocessar|gerar|montar|cruzar";
const GERUNDIOS =
  "consultando|buscando|verificando|levantando|checando|pesquisando|analisando|procurando|processando|calculando|refazendo|conferindo|gerando|montando";

/** "Aguarde.", "Aguarde um momento, por favor.", "Só um instante!" — a frase toda é o pedido de espera. */
const RX_ESPERA =
  /^(?:(?:por favor|ok|certo|tudo bem),?\s+)?(?:aguarde|espere|s[oó] um (?:momento|instante|pouco)|um (?:momento|instante))(?:\s+(?:s[oó]\s+)?um (?:momento|instante|pouco))?(?:,?\s*por favor)?\s*[.!…]*$/i;
/** Frase terminando em "…, aguarde um momento." */
const RX_ESPERA_FIM = /[,;]\s*(?:aguarde|espere)(?:\s+(?:s[oó]\s+)?um (?:momento|instante|pouco))?(?:,?\s*por favor)?\s*[.!…]*$/i;
/** Anúncio em primeira pessoa, sem negação: "Vou consultar…", "Estou buscando…", "Já te trago…". */
const RX_ANUNCIO = new RegExp(
  `^(?:(?:certo|ok|entendi|perfeito|beleza|claro|agora|então|ent[aã]o)[,.!]?\\s+)*(?:eu\\s+)?(?:(?:vou|irei|vamos)\\s+(?:agora\\s+|j[aá]\\s+|em seguida\\s+|rapidamente\\s+)?(?:${VERBOS})|(?:estou|estamos)\\s+(?:${GERUNDIOS})|j[aá]\\s+(?:te\\s+)?(?:trago|retorno|volto|envio|mostro)|deixa(?:-me| eu)\\s+(?:ver|consultar|buscar|verificar|checar|conferir))\\b`,
  "i",
);

/**
 * Promessa CONDICIONAL não é promessa quebrada: "assim que você confirmar, vou
 * buscar" devolve a vez à pessoa, e o próximo turno cumpre. Idem para oferta
 * ("se quiser, posso…") e para pergunta.
 */
const RX_CONDICIONAL =
  /\b(assim que|se (voc[eê] )?(quiser|preferir|desejar|confirmar|puder)|caso|quando (voc[eê] )?(confirmar|informar|escolher)|depois que|ap[oó]s (sua|a sua) confirma[cç][aã]o|posso|podemos|gostaria que eu|quer que eu|deseja que eu|confirma\b|confirme\b)/i;

/** A última frase do texto — é ali que a promessa quebrada mora. */
function ultimaFrase(texto: string): string {
  const paragrafos = String(texto ?? "").split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const ultimo = (paragrafos.at(-1) ?? "").replace(/^[-*>\s]+/, "");
  const frases = ultimo.split(/(?<=[.!…])\s+/).filter(Boolean);
  return frases.at(-1) ?? "";
}

export type Promessa = { promessa: boolean; trecho: string };

/**
 * O texto termina prometendo uma ação que não aconteceu neste turno?
 *
 * Olha só a CAUDA (últimas duas frases do último parágrafo): uma resposta
 * completa que começa com "vou verificar o cadastro…" e depois entrega os dados
 * não é promessa quebrada. Na dúvida (pergunta, condição, oferta) → `false`:
 * forçar uma passada à toa custa um turno inteiro de modelo.
 */
export function terminaEmPromessa(texto: string): Promessa {
  const t = ultimaFrase(texto);
  if (!t || t.length > 240 || t.includes("?")) return { promessa: false, trecho: "" };
  if (RX_CONDICIONAL.test(t) || /\bn[aã]o\b/i.test(t)) return { promessa: false, trecho: "" };
  const promete = RX_ESPERA.test(t) || RX_ESPERA_FIM.test(t) || RX_ANUNCIO.test(t);
  return promete ? { promessa: true, trecho: t.slice(0, 160) } : { promessa: false, trecho: "" };
}

/** A instrução da passada de cumprimento. Vai como mensagem do usuário, depois do histórico do turno. */
export const NOTA_CUMPRIR_PROMESSA =
  "Sua última mensagem prometeu uma consulta (\"aguarde\", \"vou buscar…\"), mas o turno terminou sem ela. " +
  "Não existe 'depois' neste chat: a pessoa só verá o que você entregar AGORA. " +
  "Faça a consulta prometida agora, com as ferramentas disponíveis, e responda com o resultado. " +
  "NÃO repita o anúncio nem peça para aguardar. " +
  "Se a consulta não for possível (falta um dado, a ferramenta não existe ou falhou), diga em UMA frase o que faltou.";
