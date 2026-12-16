/**
 * O CATÁLOGO COBRE O ASSUNTO PEDIDO? — e, se não cobre, sai da frente.
 *
 * O caso que originou este módulo, medido em 21/08/2026 com o catálogo real:
 *
 *   "Me retorne os atestados do colaborador 23087"
 *      1º  0.686  consultar_feedback
 *      2º  0.675  informacoes_pessoais_funcionais
 *      3º  0.669  relatorio_espelho_ponto
 *
 * Não existe ferramenta de atestado na base — e o assistente entregava feedback.
 * Pior: com CONFIANÇA, porque 0.686 está acima do piso `MIN_SEM` (0,60).
 *
 * ── Por que a similaridade não podia resolver isto ──────────────────────────
 * Comparando dois turnos reais:
 *
 *   "quero ver as férias do 205818"      topo 0.647  →  ferramenta CERTA
 *   "atestados do colaborador 23087"     topo 0.686  →  ferramenta ERRADA
 *
 * A errada pontua MAIS ALTO que a certa. Embedding mede proximidade de DOMÍNIO,
 * não de assunto: qualquer frase sobre um colaborador de RH passa de 0,60. Um
 * piso absoluto sobre essa grandeza não separa acerto de erro, e é por isso que
 * o alerta de seleção fraca disparava em 7,8% dos turnos sem pegar este.
 *
 * ── Três heurísticas testadas e derrubadas antes desta ──────────────────────
 * 1. ÂNCORA LEXICAL (algum termo da pergunta aparece no texto de alguma tool):
 *    turnos sem âncora usam ferramenta a 22%, com âncora a 21% — sinal ZERO.
 * 2. A mesma, restrita a perguntas autônomas: 35% de falso alarme. Quebra em
 *    "Quais são os dados do Tony Oliveira?" (nome próprio) e "os colaboradores
 *    que eu lidero" (verbo fora do catálogo).
 * 3. COERÊNCIA DO TOPO (as candidatas falam entre si?): acerta "atestados" (0%)
 *    e erra "quanto recebeu em março" (também 0%, e ali a ferramenta existe).
 *
 * As três falham porque a pergunta "este catálogo cobre este assunto?" é
 * semântica, e nenhuma delas lê significado. O modelo barato lê: 9 de 10 no
 * conjunto de checagem, incluindo o "atestados" que as três erraram.
 *
 * ── O que fazer quando não cobre ────────────────────────────────────────────
 * Regra do dono, 21/08/2026: "sem tool, prioritariamente buscar da
 * documentação, nem precisa dizer que não encontrou ferramenta". Então o
 * desfecho é CORTAR as ferramentas do turno e deixar o RAG responder — não
 * anunciar ausência. O usuário não precisa saber como o cardápio é montado.
 *
 * ── Por que este arquivo é PURO ─────────────────────────────────────────────
 * O tipo e o prompt ficam separados da chamada ao modelo (`cobertura.ts`) pelo
 * mesmo motivo de `module-match` × `module-select` e `guard-catalog` × `guards`:
 * o prompt é a parte que se erra, e testá-lo não pode exigir chave de provedor
 * nem variável de ambiente. A primeira versão dele reprovava "marcações de
 * ponto DA MINHA EQUIPE" por confundir recorte com assunto — defeito de texto,
 * pego por leitura, não por execução.
 */
/** O mínimo que o classificador precisa saber de cada candidata. */
export type CandidataCobertura = { key: string; name: string; description?: string | null };

export type Cobertura = {
  /** `false` = nenhuma candidata trata do assunto; o turno vira documentação. */
  cobre: boolean;
  /** Chave da que cobre, quando o modelo aponta uma. Só diagnóstico. */
  qual: string | null;
  /** Não deu para decidir (sem chave, timeout, erro) — o turno segue como antes. */
  indefinido: boolean;
};

/**
 * Quantas o juiz lê. Era 6 — e o cardápio chega a 12-18. Ordenar pelo ranking
 * não basta: as ESSENCIAIS (`always_include`, como `estrutura_filiais`) não têm
 * nota e caíam para depois da 6ª, e o juiz passava a dizer "não cobre" para
 * "filiais da empresa 1" (replay de 15/12/2026: ordenar só pelo ranking
 * consertou 2 turnos e quebrou outros 2). Com todas na lista, nenhuma some.
 * Custo: ~150 caracteres por candidata a mais, num modelo barato.
 */
export const MAX_CANDIDATAS = 18;
const MAX_DESC = 150;

/** Monta o prompt. Separado para ser inspecionável em teste sem chamar modelo. */
export function promptDeCobertura(pergunta: string, candidatas: readonly CandidataCobertura[]): string {
  const lista = candidatas
    .slice(0, MAX_CANDIDATAS)
    .map((t, i) => `${i + 1}. ${t.name} — ${String(t.description ?? "").replace(/\s+/g, " ").slice(0, MAX_DESC)}`)
    .join("\n");
  return `Assistente de RH. Pedido do usuário:
"${pergunta}"

Ferramentas disponíveis:
${lista}

Alguma dessas ferramentas trata do ASSUNTO pedido?
- true se alguma cobre o assunto, MESMO que o pedido acrescente um recorte (uma pessoa, um período, uma equipe) — recorte é parâmetro, não assunto diferente.
- false quando NENHUMA trata do assunto pedido, ainda que todas sejam de RH. Ex.: pedir ATESTADO e só existirem ferramentas de feedback, ponto e cadastro → false.
- false quando o pedido é sobre NORMA, POLÍTICA ou COMO FAZER (documentação), não sobre dados.
"qual" = número da ferramenta que cobre, ou null.`;
}

/**
 * Ordena as candidatas pela NOTA do ranking (maior primeiro), antes do corte em
 * `MAX_CANDIDATAS`. As que não têm nota (essenciais, dependências puxadas) vêm
 * depois, na ordem em que chegaram.
 *
 * Sem isto o juiz lia as 6 primeiras na ordem de MONTAGEM do cardápio, e a
 * melhor do ranking podia ficar de fora: QA de 15/12/2026, turno 2
 * (`estrutura_centros_custo` 0,735 em 11º de 12) e turno 8
 * (`consultar_beneficios` 0,799 em 7º de 8). Nos dois o veredito foi "não
 * cobre", as ferramentas foram cortadas e o modelo inventou a tabela.
 */
export function ordenarCandidatasPorRanking<T extends { key: string }>(
  candidatas: readonly T[],
  ranking: readonly (readonly [string, number])[] | null | undefined,
): T[] {
  const nota = new Map<string, number>();
  for (const [k, s] of ranking ?? []) if (!nota.has(k)) nota.set(k, s);
  return candidatas
    .map((c, i) => ({ c, i, s: nota.get(c.key) }))
    .sort((a, b) => {
      if (a.s != null && b.s != null) return b.s - a.s || a.i - b.i;
      if (a.s != null) return -1;
      if (b.s != null) return 1;
      return a.i - b.i;
    })
    .map((x) => x.c);
}
