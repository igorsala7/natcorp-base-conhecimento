/**
 * IDENTIFICADOR DE PESSOA PRECISA TER PROCEDÊNCIA.
 *
 * O modelo escreveu "Encontrei! TONY OLIVEIRA tem a matrícula 269084" e chamou
 * seis ferramentas com esse número. Conferido contra a API: 269084 **não existe
 * em nenhum campo de nenhum dos 96 registros** da filial — não é cod_candidato,
 * não é centro de custo, não é de outro colaborador. Foi inventado, e narrado
 * como se fosse resultado de consulta (14/08/2026).
 *
 * Regra de prompt não cobre isto: ela depende de o modelo ser honesto sobre uma
 * consulta que ele acha que fez. Aqui a verificação é do servidor e é binária —
 * o número está entre os dados que passaram por este turno, ou a chamada não sai.
 *
 * ── As três procedências legítimas ──────────────────────────────────────────
 *   · apareceu em algum RESULTADO deste turno (inclusive tabelas da tela);
 *   · é a matrícula de QUEM PERGUNTA (consulta dos próprios dados);
 *   · a pessoa DIGITOU o número na mensagem.
 *
 * Fora disso é invenção — e invenção que "funciona" é a pior, porque devolve
 * dados verdadeiros da pessoa errada.
 *
 * Puro e sem IO.
 */

/** Parâmetros que identificam PESSOA. `_user` fica de fora: é a identidade. */
const RX_PESSOA = /(^|_)(matricula|mat_alvo|cod_candidato|cod_paciente|cpf)$/i;

export function ehParamDePessoa(nome: string): boolean {
  const n = String(nome ?? "").toLowerCase();
  if (/_user$|solicitante|aprov/.test(n)) return false;
  return RX_PESSOA.test(n);
}

/** Só dígitos — compara 000123, "123" e 123 como o mesmo número. */
export function normalizarId(v: unknown): string {
  const d = String(v ?? "").replace(/\D/g, "");
  return d.replace(/^0+/, "") || d;
}

export type FonteDeIds = {
  /** Linhas de todos os datasets do turno (resultados de ferramenta + tabelas da tela). */
  linhas: Record<string, unknown>[];
  /** Identidade de quem pergunta. */
  identidade: (string | null | undefined)[];
  /** Texto que a pessoa escreveu neste turno e nos anteriores. */
  texto: string;
  /**
   * Identificadores que passaram por TURNOS ANTERIORES desta conversa.
   *
   * Sem isto, encadear era impossível: "quais colaboradores do meu centro de
   * custo" trazia 15 matrículas, e "quais deles estão de férias" era RECUSADA —
   * os datasets são por turno, então na pergunta seguinte aqueles números já não
   * tinham procedência. Visto em produção (19/08/2026): o agente foi barrado,
   * tentou de novo com lista vazia e respondeu com os dados de uma pessoa só.
   * Para quem usava, ele "se perdeu".
   *
   * Vem de `idsParaProcedencia`, que extrai dos DADOS (resultado de API, tabela
   * da tela) — nunca do texto da resposta anterior. A distinção é o guard
   * inteiro: o incidente que o criou foi o modelo ESCREVER uma matrícula
   * inventada e consultá-la. Texto que o modelo produziu não é procedência.
   */
  idsAnteriores?: ReadonlySet<string>;
};

/**
 * O identificador tem procedência?
 *
 * Varre TODOS os valores das linhas, não só as colunas com cara de matrícula: o
 * número pode ter vindo de `cod_candidato` numa consulta anterior e ser
 * legítimo. O que se quer barrar é o número que não veio de lugar nenhum.
 */
/**
 * Separa lista em UM parâmetro: `"16519,19127,1864"` são três matrículas.
 *
 * Várias APIs aceitam a lista por vírgula num campo só, e o loop `batch` do
 * `tool-builder` monta exatamente isso. `normalizarId` tira tudo que não é
 * dígito, então a lista inteira virava UM número gigante — que nunca casa com
 * célula nenhuma, e a chamada era barrada mesmo com todas as matrículas tendo
 * procedência legítima.
 *
 * Visto em produção (19/08/2026): 40 matrículas vindas da tabela da tela foram
 * recusadas em bloco; o modelo caiu para "empresa inteira, todas as situações",
 * a resposta veio com 92 MB e o provedor derrubou o turno. O guard estava
 * certo em existir e errado em ler.
 */
export function separarValores(valor: unknown): unknown[] {
  if (Array.isArray(valor)) return valor;
  const s = String(valor ?? "");
  return /[,;]/.test(s) ? s.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : [valor];
}

export function temProcedencia(valor: unknown, fonte: FonteDeIds): boolean {
  // Lista num campo só: CADA item precisa de procedência, e um item sem ela
  // reprova o conjunto — é o mesmo rigor de antes, agora lendo certo.
  const partes = separarValores(valor);
  if (partes.length > 1) return partes.every((v) => temProcedencia(v, fonte));

  const alvo = normalizarId(valor);
  if (!alvo || alvo.length < 3) return true; // curto demais para ser invenção perigosa

  for (const id of fonte.identidade) {
    if (id && normalizarId(id) === alvo) return true;
  }
  // Dígitos que a pessoa escreveu — inclusive com pontuação de CPF.
  for (const m of String(fonte.texto ?? "").matchAll(/\d[\d.\-/]{2,}/g)) {
    if (normalizarId(m[0]) === alvo) return true;
  }
  for (const linha of fonte.linhas) {
    for (const v of Object.values(linha)) {
      if (v == null) continue;
      const t = typeof v;
      if (t !== "string" && t !== "number") continue;
      if (normalizarId(v) === alvo) return true;
    }
  }
  // Turnos anteriores da MESMA conversa — só o que veio de dados reais.
  return fonte.idsAnteriores?.has(alvo) === true;
}

/** Teto de identificadores guardados por turno. Metadado, não arquivo. */
const MAX_IDS_TURNO = 400;
/** Comprimento plausível de matrícula/CPF, já normalizado (só dígitos). */
const MIN_DIGITOS = 3;
const MAX_DIGITOS = 14;

/**
 * Os identificadores de um turno, para a conversa seguinte poder encadear.
 *
 * Varre TODOS os valores das linhas, como `temProcedencia` faz — restringir às
 * colunas com cara de matrícula deixaria de fora justamente o caso real, em que
 * o número aparece numa coluna de nome inesperado.
 *
 * Guarda só o que TEM FORMA de identificador de pessoa (3 a 14 dígitos): sem
 * esse filtro, um dataset de 400 linhas × 20 colunas viraria 8 mil valores em
 * `messages.payload`, em toda mensagem — o metadado ficaria maior que a
 * mensagem.
 */
export function idsParaProcedencia(
  linhas: Record<string, unknown>[],
  max = MAX_IDS_TURNO,
): string[] {
  const out = new Set<string>();
  for (const linha of linhas) {
    for (const v of Object.values(linha)) {
      if (v == null) continue;
      const t = typeof v;
      if (t !== "string" && t !== "number") continue;
      // Texto com letras não é identificador — evita guardar nome e endereço.
      if (t === "string" && /[a-zA-ZÀ-ÿ]/.test(v as string)) continue;
      const id = normalizarId(v);
      if (id.length < MIN_DIGITOS || id.length > MAX_DIGITOS) continue;
      out.add(id);
      if (out.size >= max) return [...out];
    }
  }
  return [...out];
}

/**
 * Qual ferramenta do turno resolve NOME → matrícula.
 *
 * A recusa precisa dizer O QUE FAZER com nome próprio, não "consulte o
 * cadastro": instrução genérica é instrução que o modelo interpreta, e ele já
 * mostrou o que faz quando interpreta. Se nenhuma resolvedora sobrou no turno
 * (o teto de ferramentas é 6), a recusa diz isso — melhor admitir que não dá do
 * que mandar chamar algo que não está lá.
 */
export function resolvedoraDeNome(disponiveis: string[]): string | null {
  const ordem = [/informacoes_pessoais_funcionais_resumido/, /informacoes_pessoais_funcionais/, /colaborador/, /pessoa/];
  for (const rx of ordem) {
    const achou = disponiveis.find((k) => rx.test(k));
    if (achou) return achou;
  }
  return null;
}

/** A recusa que volta ao modelo no lugar do resultado. */
export function recusaSemProcedencia(
  param: string,
  valor: unknown,
  disponiveis: string[] = [],
): Record<string, unknown> {
  const resolvedora = resolvedoraDeNome(disponiveis);
  const comoResolver = resolvedora
    ? `Se a pessoa foi citada pelo NOME, chame "${resolvedora}" filtrando pela empresa/filial dela, ache o ` +
      `registro cujo nome corresponde e use a MATRÍCULA que vier ali. Só então refaça esta consulta.`
    : `Nenhuma ferramenta de cadastro está disponível neste turno para achar a matrícula pelo nome. ` +
      `Diga isso à pessoa e PEÇA a matrícula — não tente adivinhar.`;
  return {
    _recusado: true,
    _erro:
      `O valor "${String(valor)}" informado em "${param}" NÃO veio de nenhuma consulta deste turno, ` +
      `nem da identidade de quem perguntou, nem do que a pessoa escreveu. A chamada foi BLOQUEADA. ` +
      `Não repita este número. ${comoResolver} ` +
      `Nunca deduza nem componha um identificador: um número inventado que por acaso exista devolve ` +
      `dados verdadeiros da pessoa errada.`,
  };
}

// ── EMPRESA E FILIAL ────────────────────────────────────────────────────────
/**
 * CÓDIGO DE EMPRESA OU FILIAL TAMBÉM PRECISA TER PROCEDÊNCIA.
 *
 * QA de 15/12/2026 (stefanini-dev, 35 empresas): o modelo chutou `p_empresa=26`
 * (era a 27), `p_empresa=5` (não existe; era a 20) e `p_empresa=31` para a
 * W3haus (era a 43). A trava de matrícula não cobria estes parâmetros, e ela
 * ignora de propósito números de menos de 3 dígitos — que é o tamanho de um
 * código de empresa.
 *
 * Aqui o critério é mais estreito que o da matrícula, porque número pequeno
 * aparece em todo lugar (contagens, quantidades): só vale o código que esteve
 * numa COLUNA do mesmo tipo (empresa/filial) de um resultado do turno, que a
 * pessoa DIGITOU como número isolado, que é da IDENTIDADE de quem pergunta, ou
 * que a conversa já FIXOU numa chamada bem-sucedida (fatos da conversa).
 */
export type TipoEstrutura = "empresa" | "filial";

const RX_ESTRUTURA = /^(p_)?(cod_?)?(empresa|filial)$/i;

/** O parâmetro é código de empresa ou de filial (não o do usuário logado)? */
export function tipoDeCodigoEstrutura(nome: string): TipoEstrutura | null {
  const m = String(nome ?? "").match(RX_ESTRUTURA);
  return m ? (m[3]!.toLowerCase() as TipoEstrutura) : null;
}

/** Chave usada no conjunto de turnos anteriores: `empresa:43`. */
const chaveEstrutura = (tipo: TipoEstrutura, id: string) => `${tipo}:${id}`;

/** Os fatos da conversa (empresa/filial já usados com sucesso) como chaves de procedência. */
export function chavesDeEstruturaDosFatos(fatos: readonly { chave: string; valor: string }[]): string[] {
  const out: string[] = [];
  for (const f of fatos) {
    if (f.chave !== "empresa" && f.chave !== "filial") continue;
    for (const v of separarValores(f.valor)) {
      const id = normalizarId(v);
      if (id) out.push(chaveEstrutura(f.chave, id));
    }
  }
  return out;
}

const RX_PALAVRA_EMPRESA = /^(empresa|empresas|emp|cia|companhia)$/i;
const RX_PALAVRA_FILIAL = /^(filial|filiais|fil|unidade|loja)$/i;
const RX_LIGACAO = /^(a|o|da|do|de|na|no|e|,|n[º°o]?|cod|c[oó]digo|n[uú]mero)$/i;

/**
 * Códigos que a pessoa DIGITOU, por tipo. Revisão de 15/12/2026: antes,
 * qualquer dígito da pergunta valia ("w3haus" dava 3; "15/12", "top 10"), o
 * que abria a trava justamente para os códigos pequenos. Agora vale:
 *  - número isolado logo depois de "empresa"/"filial" (com "da", "nº", "código"
 *    no meio): "empresa 20", "filial nº 5", "filiais 1 e 4";
 *  - a mensagem inteira ser só um número ("20", "a 20"): resposta a uma
 *    escolha que o próprio assistente ofereceu — vale para os dois tipos.
 */
export function codigosDigitados(texto: string): { empresa: string[]; filial: string[]; soltos: string[] } {
  const out = { empresa: [] as string[], filial: [] as string[], soltos: [] as string[] };
  const t = String(texto ?? "").trim();
  const curta = t.match(/^(?:a|o|e|é|na|no|da|do)?\s*(\d{1,6})\s*[.!]?$/i);
  if (curta) out.soltos.push(normalizarId(curta[1]));
  const tokens = t.split(/\s+|(?=,)|(?<=,)/).filter(Boolean);
  let tipo: "empresa" | "filial" | null = null;
  for (const tok of tokens) {
    const limpo = tok.replace(/[?!.:;()]+$/g, "");
    if (RX_PALAVRA_EMPRESA.test(limpo)) { tipo = "empresa"; continue; }
    if (RX_PALAVRA_FILIAL.test(limpo)) { tipo = "filial"; continue; }
    if (tipo && /^\d{1,6}$/.test(limpo)) { out[tipo].push(normalizarId(limpo)); continue; }
    if (tipo && RX_LIGACAO.test(limpo)) continue;
    tipo = null;
  }
  return out;
}

/** Códigos digitados em mensagens anteriores, como chaves (`empresa:20`). */
export function chavesDigitadas(mensagens: readonly string[]): string[] {
  const out: string[] = [];
  for (const m of mensagens) {
    const d = codigosDigitados(m);
    for (const id of d.empresa) out.push(chaveEstrutura("empresa", id));
    for (const id of d.filial) out.push(chaveEstrutura("filial", id));
  }
  return out;
}

export function temProcedenciaEstrutura(valor: unknown, tipo: TipoEstrutura, fonte: FonteDeIds): boolean {
  const partes = separarValores(valor);
  if (partes.length > 1) return partes.every((v) => temProcedenciaEstrutura(v, tipo, fonte));
  const alvo = normalizarId(valor);
  if (!alvo) return true; // sem dígito: não é código; quem valida é a API

  // A identidade só fornece EMPRESA: não existe "filial do usuário" no token.
  if (tipo === "empresa") for (const id of fonte.identidade) if (id && normalizarId(id) === alvo) return true;
  // O que a pessoa DIGITOU: perto de "empresa"/"filial", ou resposta curta ("a 20").
  const dig = codigosDigitados(String(fonte.texto ?? ""));
  if (dig[tipo].includes(alvo) || dig.soltos.includes(alvo)) return true;
  const rxColuna = tipo === "empresa" ? /empresa/i : /filial/i;
  for (const linha of fonte.linhas) {
    for (const [k, v] of Object.entries(linha)) {
      if (v == null || !rxColuna.test(k)) continue;
      if (typeof v !== "string" && typeof v !== "number") continue;
      if (normalizarId(v) === alvo) return true;
    }
  }
  return fonte.idsAnteriores?.has(chaveEstrutura(tipo, alvo)) === true;
}

/** A recusa que volta ao modelo: diz COMO achar o código pelo nome. */
export function recusaSemProcedenciaEstrutura(
  param: string,
  valor: unknown,
  tipo: TipoEstrutura,
  disponiveis: string[] = [],
): Record<string, unknown> {
  const resolvedora = disponiveis.find((k) => (tipo === "empresa" ? /estrutura_empresas/ : /estrutura_filiais/).test(k)) ?? null;
  const como = resolvedora
    ? tipo === "empresa"
      ? `Se a empresa foi citada pelo NOME (razão social ou nome comercial), chame "${resolvedora}" com o parâmetro ` +
        `nome (ex.: nome="data analytics") e use o cod_empresa que vier. Se vier mais de uma, PERGUNTE ao usuário qual.`
      : `Se a filial foi citada pelo NOME ou pela CIDADE, chame "${resolvedora}" com nome ou cidade (ex.: ` +
        `cidade="campina grande") e use o cod_filial (e o cod_empresa) que vierem. Se vier mais de uma, PERGUNTE ao usuário qual.`
    : `Nenhuma ferramenta de estrutura está disponível neste turno para achar o código pelo nome: PERGUNTE ao usuário o código.`;
  return {
    _recusado: true,
    _erro:
      `O código de ${tipo} "${String(valor)}" informado em "${param}" NÃO veio de nenhuma consulta deste turno, ` +
      `nem da identidade de quem perguntou, nem do que a pessoa escreveu. A chamada foi BLOQUEADA. Não repita este ` +
      `código. ${como} Nunca deduza um código de ${tipo}: um código errado que exista devolve dados verdadeiros de ` +
      `outra ${tipo}.`,
  };
}
