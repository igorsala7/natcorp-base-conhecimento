/**
 * Ferramenta de destino ORACLE: a parte PURA (sem driver, sem rede).
 *
 * Uma ferramenta Oracle não tem URL. O `path_template` guarda a CHAMADA PL/SQL que o
 * administrador cadastrou, com binds nomeados:
 *
 *   PKG_CHATBOT.PRC_ALGO(:p_empresa, :p_matricula, :cur_resultado)
 *   :retorno := PKG_AI.FNCT_GERAR_CSV_IR(:p_competencia)
 *
 * O MODELO nunca escreve SQL: ele só preenche valores de parâmetro, que entram como
 * BIND (nunca concatenados no texto). O texto da chamada vem do cadastro, que só o
 * admin edita, e passa pela validação abaixo, que recusa mais de um comando.
 *
 * Bind de ENTRADA = um parâmetro cadastrado com o mesmo nome. Qualquer outro bind é de
 * SAÍDA. Saída chamada `cur`/`cursor`, começando com `cur_` ou terminando em `_cursor`/`_cur` é um
 * SYS_REFCURSOR (vira lista de linhas); as demais voltam como texto (CLOB incluído) e,
 * quando o texto é JSON, já chegam interpretadas.
 */

/** Prefixo do `baseUrl` de uma ferramenta Oracle. Não é endereço: marca o destino. */
export const ORACLE_BASE_URL = "oracle:";

/** Teto de linhas de um cursor entregues ao modelo, quando a ferramenta não diz outro. */
export const ORACLE_LIMITE_LINHAS = 500;

/** Prelúdio padrão: identifica o usuário na sessão do banco antes da ação. */
export const ORACLE_SESSAO_PADRAO = "begin usuario.seta_user(:usuario); end;";

const IDENT = String.raw`[A-Za-z][A-Za-z0-9_$#]*`;
const NOME_QUALIFICADO = String.raw`${IDENT}(?:\.${IDENT}){0,2}`;
/** `[:ret :=] dono.pacote.rotina[(args)]`, sem ponto e vírgula. */
const CHAMADA = new RegExp(String.raw`^\s*(?::(${IDENT})\s*:=\s*)?(${NOME_QUALIFICADO})\s*(?:\(([\s\S]*)\))?\s*$`);

export type BindSaida = { nome: string; cursor: boolean };

export type ChamadaOracle = {
  /** Bloco anônimo pronto para executar. */
  plsql: string;
  /** Binds na ordem em que aparecem (sem repetição), em minúsculas. */
  binds: string[];
  entradas: string[];
  saidas: BindSaida[];
};

/** Nomes dos binds `:nome` de um texto PL/SQL, em minúsculas e sem repetição. Ignora `:=`. */
export function bindsDoTexto(texto: string): string[] {
  // Literais entre aspas simples não contêm binds: tira antes de procurar.
  const semLiterais = texto.replace(/'(?:[^']|'')*'/g, "''");
  const vistos: string[] = [];
  for (const m of semLiterais.matchAll(/:([A-Za-z][A-Za-z0-9_$#]*)/g)) {
    const n = (m[1] ?? "").toLowerCase();
    if (!n) continue;
    if (!vistos.includes(n)) vistos.push(n);
  }
  return vistos;
}

function ehCursor(nome: string): boolean {
  // `cur_` e não `cur`: nomes de RH como :curriculo_json ou :curso viravam cursor.
  return /^cur(_|sor$|$)/i.test(nome) || /_(cursor|cur)$/i.test(nome);
}

const dois = (n: number) => String(n).padStart(2, "0");
/**
 * Data do Oracle sem fuso. O DATE não tem fuso e o driver o lê no fuso do processo;
 * `toISOString()` converteria para UTC e mudaria o dia fora de um servidor em UTC.
 */
function dataLocal(d: Date): string {
  const dia = `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
  const h = d.getHours(), m = d.getMinutes(), s = d.getSeconds();
  return h || m || s ? `${dia}T${dois(h)}:${dois(m)}:${dois(s)}` : dia;
}

/**
 * Valida a chamada cadastrada e separa entradas de saídas. Devolve `{ erro }` com uma
 * mensagem para o ADMIN (é exibida no cadastro e no teste da ferramenta).
 */
export function interpretarChamada(template: string, nomesDeParametro: readonly string[]): ChamadaOracle | { erro: string } {
  const texto = String(template ?? "").trim();
  if (!texto) return { erro: "Informe a chamada PL/SQL, por exemplo PKG_X.PRC_Y(:p_empresa, :cur_resultado)." };
  if (texto.length > 2000) return { erro: "A chamada passou de 2.000 caracteres." };
  // Um comando só. Ponto e vírgula, comentário ou bloco permitiriam encadear outro.
  if (/;|--|\/\*/.test(texto.replace(/'(?:[^']|'')*'/g, "''"))) {
    return { erro: "A chamada deve ser um comando só, sem ponto e vírgula nem comentários." };
  }
  const m = CHAMADA.exec(texto);
  if (!m) return { erro: "Formato não reconhecido. Use PACOTE.ROTINA(:bind, ...) ou :retorno := PACOTE.FUNCAO(:bind, ...)." };
  const args = m[3] ?? "";
  // Dentro dos parênteses só cabem binds, literais simples e `=>` (notação nomeada).
  const argsLimpos = args.replace(/'(?:[^']|'')*'/g, "''");
  if (/\b(begin|end|declare|execute|immediate|select|insert|update|delete|merge|drop|alter|grant|commit|rollback)\b/i.test(argsLimpos)) {
    return { erro: "Os argumentos só podem ter binds (:nome), números, textos entre aspas e =>." };
  }
  if (!/^[\s\w$#:'.,=>\-]*$/.test(argsLimpos)) {
    return { erro: "Os argumentos só podem ter binds (:nome), números, textos entre aspas e =>." };
  }

  const binds = bindsDoTexto(texto);
  const params = new Set(nomesDeParametro.map((n) => n.toLowerCase()));
  const retorno = m[1]?.toLowerCase();
  if (retorno && params.has(retorno)) {
    return { erro: `O retorno :${retorno} tem o nome de um parâmetro de entrada. Use outro nome.` };
  }
  const entradas = binds.filter((b) => params.has(b));
  const saidas = binds.filter((b) => !params.has(b)).map((nome) => ({ nome, cursor: ehCursor(nome) }));
  return { plsql: `begin ${texto}; end;`, binds, entradas, saidas };
}

/** Identificador Oracle seguro para `ALTER SESSION SET CURRENT_SCHEMA`. */
export function schemaValido(s: string | null | undefined): string | null {
  const v = String(s ?? "").trim();
  return /^[A-Za-z][A-Za-z0-9_$#]{0,127}$/.test(v) ? v.toUpperCase() : null;
}

/** Valores da identidade disponíveis ao prelúdio de sessão, pelo nome do bind. */
export type IdentidadeSessao = {
  usuario?: string;
  empresa?: string;
  matricula?: string;
  perfil?: string;
  painel?: string;
  portal?: string;
  base?: string;
};

/** Identidade do token no formato do prelúdio (o painel PO/PG/PC vem em `portal`). */
export function identidadeDaSessao(i: Partial<Record<string, string>>): IdentidadeSessao {
  return {
    usuario: i.usuario,
    empresa: i.cod_empresa,
    matricula: i.matricula,
    perfil: i.perfil,
    painel: i.portal,
    portal: i.portal,
    base: i.base,
  };
}

/**
 * Binds do prelúdio. Só os que o texto usa: o Oracle recusa bind sobrando (ORA-01036).
 * Um bind usado sem valor na identidade é erro: rodar `seta_user(null)` deixaria a
 * sessão sem usuário, e o pacote cairia no que estivesse lá antes.
 */
export function bindsDaSessao(prelude: string, ident: IdentidadeSessao): Record<string, string> | { erro: string } {
  const out: Record<string, string> = {};
  for (const b of bindsDoTexto(prelude)) {
    const v = (ident as Record<string, string | undefined>)[b];
    if (v == null || String(v).trim() === "") {
      return { erro: `A sessão do banco precisa de "${b}", que não veio na identidade deste usuário.` };
    }
    out[b] = String(v);
  }
  return out;
}

/** Texto que parece JSON vira objeto; o resto fica como está. */
export function talvezJson(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const t = v.trim();
  if (!(t.startsWith("{") || t.startsWith("["))) return v;
  try {
    return JSON.parse(t);
  } catch {
    try {
      return JSON.parse(t.replace(/[\r\n\t]/g, ""));
    } catch {
      return v;
    }
  }
}

/** Chaves em minúsculas (o Oracle devolve colunas em maiúsculas) e datas em ISO. */
export function normalizarLinha(linha: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(linha)) {
    out[k.toLowerCase()] = v instanceof Date ? dataLocal(v) : v;
  }
  return out;
}

/**
 * Resultado entregue ao modelo. Com UMA saída só, ela é o resultado (o caso comum:
 * uma função que devolve JSON, ou um cursor). Com várias, um objeto por nome.
 */
export function montarResultado(
  saidas: readonly BindSaida[],
  valores: Record<string, unknown>,
  linhasPorCursor: Record<string, { linhas: Record<string, unknown>[]; temMais: boolean }>,
): unknown {
  const porNome: Record<string, unknown> = {};
  for (const s of saidas) {
    if (s.cursor) {
      const c = linhasPorCursor[s.nome] ?? { linhas: [], temMais: false };
      porNome[s.nome] = {
        items: c.linhas.map(normalizarLinha),
        count: c.linhas.length,
        ...(c.temMais
          ? { _truncado: `Há mais registros do que os ${c.linhas.length} entregues. Diga que a lista está incompleta e sugira filtrar. NÃO apresente totais como definitivos.` }
          : {}),
      };
    } else {
      porNome[s.nome] = talvezJson(valores[s.nome]);
    }
  }
  if (saidas.length === 0) return { ok: true, mensagem: "Executado sem retorno." };
  const unica = saidas.length === 1 ? saidas[0] : undefined;
  if (unica) return porNome[unica.nome];
  return porNome;
}

/** Texto legível da chamada para o log, com os valores sensíveis redigidos. */
export function chamadaParaLog(
  plsql: string,
  valores: Record<string, unknown>,
  sensivel: (nome: string) => boolean,
): string {
  const linhas = [plsql];
  for (const [k, v] of Object.entries(valores)) {
    const txt = sensivel(k) ? "***REDIGIDO***" : JSON.stringify(v);
    linhas.push(`  :${k} = ${txt && txt.length > 500 ? txt.slice(0, 500) + "…" : txt}`);
  }
  return linhas.join("\n");
}
