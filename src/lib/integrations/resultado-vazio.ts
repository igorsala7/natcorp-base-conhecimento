/**
 * "A API respondeu 200 e não trouxe nada" — e o que o chat faz com isso.
 *
 * O CASO QUE ORIGINOU ESTE MÓDULO (27/08, 15:45):
 *
 *   pergunta: "marcações de ponto do tony desse mês, bem como os resultados
 *              de apuração do ponto"
 *   consultar_marcacoes        200 OK  59.185 bytes   → veio, e foi respondido
 *   resultado_apuracao_ponto   200 OK     448 bytes   → {"eventos":[]}
 *
 * A apuração simplesmente SUMIU da resposta. O modelo recebeu um objeto de
 * aparência saudável (`count: 1`, `hasMore: false`, sem erro) e não teve como
 * saber que aquilo era ausência de dado. O usuário só descobriu conferindo o
 * banco — e teve de descobrir SOZINHO, no turno seguinte, que existia o
 * "espelho de ponto" como caminho alternativo.
 *
 * POR QUE `count` NÃO RESOLVE: o envelope do ORDS conta o INVÓLUCRO, não o
 * conteúdo. Aqui `count: 1` significa "um período", e o período tem zero
 * eventos. Um contador ingênuo lê 1 e conclui que veio dado.
 *
 * Isto é a mesma armadilha que o CLAUDE.md registra para `turn_id`: nulo não é
 * zero, e "um envelope vazio" não é "um registro".
 */

/** O veredito sobre um retorno de ferramenta. */
export type Vazio = {
  vazio: boolean;
  /** Como se chegou à conclusão — vai para o trace, não para o usuário. */
  motivo: string;
};

const CHEIO: Vazio = { vazio: false, motivo: "" };

/** Chaves que costumam carregar a carga útil dentro do envelope ORDS. */
const CHAVES_LISTA = ["items", "eventos", "registros", "dados", "linhas", "rows", "result", "resultado"];

/**
 * O retorno tem forma de resposta, mas não tem conteúdo?
 *
 * Três formas, todas vistas em produção:
 *  1. a lista de topo veio vazia            → {"items":[]}
 *  2. veio envelope, e o miolo está vazio   → {"items":[{"data_ini":…,"eventos":[]}]}
 *  3. não é objeto nem lista                → null / "" / []
 */
export function pareceVazio(data: unknown): Vazio {
  if (data == null) return { vazio: true, motivo: "retorno nulo" };
  if (Array.isArray(data)) {
    return data.length === 0 ? { vazio: true, motivo: "lista de topo vazia" } : CHEIO;
  }
  if (typeof data === "string") {
    return data.trim() === "" ? { vazio: true, motivo: "texto vazio" } : CHEIO;
  }
  if (typeof data !== "object") return CHEIO;

  const o = data as Record<string, unknown>;
  const listaTopo = CHAVES_LISTA.find((k) => Array.isArray(o[k]));
  if (!listaTopo) return CHEIO;

  const itens = o[listaTopo] as unknown[];
  if (itens.length === 0) return { vazio: true, motivo: `${listaTopo} vazio` };

  // ENVELOPE: todos os itens são objetos cujo único conteúdo de lista está
  // vazio. É o caso da apuração do ponto — um período, zero eventos dentro.
  // Exige que TODOS estejam vazios: um único item com dado já torna o retorno
  // útil, e chamar isso de vazio esconderia o que veio.
  const envelopes = itens.filter((it) => it && typeof it === "object" && !Array.isArray(it));
  if (envelopes.length !== itens.length) return CHEIO;

  let achouLista = false;
  for (const it of envelopes) {
    const oi = it as Record<string, unknown>;
    const listasInternas = Object.entries(oi).filter(([, v]) => Array.isArray(v));
    if (listasInternas.length === 0) return CHEIO; // objeto com campos escalares = é dado
    achouLista = true;
    if (listasInternas.some(([, v]) => (v as unknown[]).length > 0)) return CHEIO;
  }
  return achouLista
    ? { vazio: true, motivo: `${listaTopo} só com envelope sem conteúdo` }
    : CHEIO;
}

/**
 * ────────────────────────────────────────────────────────────────────────────
 * QUAL FERRAMENTA OFERECER NO LUGAR
 * ────────────────────────────────────────────────────────────────────────────
 *
 * A decisão do dono (28/08) foi: avisar que não encontrou e, se fizer sentido,
 * sugerir buscar por outra ferramenta. A primeira metade é mecânica. A segunda
 * parecia exigir um mapa escrito à mão — que seria chute de domínio meu.
 *
 * Não é preciso: o CATÁLOGO JÁ SABE. Cada ferramenta declara seus módulos em
 * `ai_tool_modules`, e as vizinhas do assunto caem sozinhas. Conferido contra o
 * banco para o caso que originou isto:
 *
 *   resultado_apuracao_ponto  ∈ OPERACIONAL/FREQUÊNCIA  ∩  PONTO E FREQUÊNCIA
 *     · frequencia_resultado_apuracao_detalhe → compartilha os DOIS
 *     · relatorio_espelho_ponto               → compartilha o segundo
 *
 * São exatamente os dois candidatos que eu teria pedido ao dono para escolher.
 * Derivar do catálogo, além de não chutar, acompanha o cadastro: ferramenta nova
 * entra na vizinhança sem ninguém lembrar de editar um mapa.
 */

/** O mínimo que se precisa saber de uma ferramenta para achar as vizinhas. */
export type ToolComModulos = {
  key: string;
  name: string;
  modules: { modulo: string; submodulo: string | null }[];
};

/** Teto de sugestões. Lista longa vira ruído e piora a escolha — mesma lição do
 *  cadastro de ferramentas, onde rótulo e lista numa linha só atrapalhavam. */
const MAX_SUGESTOES = 2;

/**
 * Chave inequívoca do par (módulo, submódulo).
 *
 * NÃO dá para concatenar com espaço: os módulos reais deste ERP contêm espaço
 * ("PONTO E FREQUÊNCIA", "OPERACIONAL"), então `{"PONTO E", "FREQUÊNCIA"}` e
 * `{"PONTO", "E FREQUÊNCIA"}` colidiriam na mesma chave e uma ferramenta seria
 * dada como vizinha de outra por acidente de espaçamento. `JSON.stringify`
 * escapa e delimita cada metade, e custa nada nesta escala.
 */
function chaveDoModulo(m: { modulo: string; submodulo: string | null }): string {
  return JSON.stringify([m.modulo, m.submodulo ?? null]);
}

/**
 * As ferramentas do mesmo assunto, entre as DISPONÍVEIS NESTE TURNO.
 *
 * Filtrar pelas disponíveis não é detalhe: sugerir uma ferramenta que não está
 * no conjunto do turno faz o modelo tentar chamá-la, falhar, e gastar mais uma
 * ida — piorando exatamente o que se queria melhorar.
 *
 * Compartilhar `modulo` E `submodulo` pesa mais que compartilhar só o módulo,
 * porque o submódulo é o recorte fino do assunto.
 */
export function vizinhasDeModulo(
  alvo: ToolComModulos,
  disponiveis: ToolComModulos[],
  max = MAX_SUGESTOES,
): ToolComModulos[] {
  const chaveFina = new Set(alvo.modules.map(chaveDoModulo));
  const chaveGrossa = new Set(alvo.modules.map((m) => m.modulo));
  if (chaveGrossa.size === 0) return [];

  const pontuadas = disponiveis
    .filter((t) => t.key !== alvo.key)
    .map((t) => {
      let ponto = 0;
      for (const m of t.modules) {
        if (chaveFina.has(chaveDoModulo(m))) ponto += 2;
        else if (chaveGrossa.has(m.modulo)) ponto += 1;
      }
      return { tool: t, ponto };
    })
    .filter((x) => x.ponto > 0);

  // Empate desfeito pelo nome: a ordem precisa ser estável entre turnos, senão
  // a mesma pergunta sugere ferramentas diferentes e o comportamento não se mede.
  pontuadas.sort((a, b) => b.ponto - a.ponto || a.tool.key.localeCompare(b.tool.key));
  return pontuadas.slice(0, max).map((x) => x.tool);
}

/** Chaves de parâmetro que identificam UMA pessoa. Empresa sozinha não conta. */
const PARAM_ID = new Set(["mat", "matricula", "cod_matricula", "cd_matricula", "cpf"]);
const RX_SQL_ID = /\b(matricula|cpf)\s*=\s*'?[\d.\-]+'?/i;

/**
 * A chamada procurou UM registro por identificador exato (matrícula, CPF)?
 * Por parâmetro de API ou por `MATRICULA = n` no SQL livre.
 */
export function buscaPorIdentificador(args: Record<string, unknown> | null | undefined): boolean {
  if (!args) return false;
  for (const [k, v] of Object.entries(args)) {
    if (PARAM_ID.has(k.toLowerCase()) && v != null && String(v).trim() !== "") return true;
  }
  return typeof args.sql === "string" && RX_SQL_ID.test(args.sql);
}

/** O recado que o modelo recebe. Nomeia as vizinhas quando o catálogo as tem. */
export function recadoDeVazio(rotulo: string, vizinhas: ToolComModulos[] = [], opts?: { idExato?: boolean }): string {
  // Identificador exato (17/12/2026): "dados da matrícula 99999999" — o vazio É a
  // resposta. O recado genérico ("não conclua que não existe") fazia o modelo
  // procurar em outras fontes até esgotar os passos (75 s) antes de dizer isso.
  if (opts?.idExato) {
    return (
      `A consulta de ${rotulo} respondeu SEM REGISTROS para o identificador pedido. ` +
      `Responda que não encontrou esse registro e peça ao usuário para conferir o número (ou informar o nome). ` +
      `No máximo UMA conferência (por exemplo, o mesmo identificador em todas as empresas); não repita a busca em outras fontes.`
    );
  }
  const base =
    `A consulta de ${rotulo} respondeu SEM REGISTROS para o filtro usado. ` +
    `DIGA isso ao usuário explicitamente — não omita o assunto da resposta, ` +
    `e não conclua que o dado não existe: pode ser filtro, período ou a fonte não estar alimentada.`;
  if (vizinhas.length === 0) return base;
  const nomes = vizinhas.map((v) => `"${v.name || v.key}"`).join(" ou ");
  return (
    `${base} Se fizer sentido para o que foi perguntado, ofereça consultar por ${nomes} — ` +
    `pergunte antes de sair chamando.`
  );
}
