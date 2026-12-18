import type { SupabaseClient } from "@supabase/supabase-js";
import { mesclarPiso, VOCABULARIO_RH } from "./vocabulario-rh";
import type { Database } from "@/lib/database.types";
import { fetchAllPaged } from "@/lib/supabase/paginate";

type DbClient = SupabaseClient<Database>;

/**
 * Ontologia do RAG: um termo canônico ("Nota Fiscal") reúne as variações que o
 * usuário digita ("NF", "nota", "NF-e"). No momento da busca, a consulta é
 * EXPANDIDA com os termos/sinônimos casados — amplia o braço LÉXICO do
 * `hybrid_search_scoped` (tsvector/trigram) mantendo o vetor na pergunta
 * original. Melhora a precisão sem depender de o usuário acertar o vocabulário.
 */

/** Forma de comparação: minúsculas, sem acento, espaços normalizados. */
export function normalizarTermo(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Termo/alias aparece na pergunta como palavra inteira (não pedaço de outra). */
export function contemTermo(perguntaNorm: string, termoNorm: string): boolean {
  if (termoNorm.length < 2) return false;
  const esc = termoNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(perguntaNorm);
}

/**
 * DONO de um termo/varredura: OU uma documentação (espaço), OU uma base.
 *
 * Exclusivo por desenho, e o CHECK `ontology_terms_um_dono` (migration
 * `20260926140000_ontologia_por_base.sql`) recusa no banco o que o tipo recusa
 * aqui. O motivo é de produto, não de modelagem: um termo com os dois donos
 * expandiria a consulta de quem lê a documentação com jargão interno de um
 * cliente — vazamento de informação comercial, porque os termos que uma empresa
 * usa dizem o que ela faz.
 */
export type DonoDaOntologia = { spaceId: string; baseId?: null } | { spaceId?: null; baseId: string };

/** Uma entrada da ontologia: formas de comparação + formas de superfície. */
/** `nodeId` = nó RESPONSÁVEL pelo termo (artigo/diretório), quando vinculado. */
export type EntradaOntologia = { matchNorms: string[]; forms: string[]; nodeId?: string | null };

/** Entradas da ontologia CASADAS na pergunta (palavra inteira) — PURA. */
export function casarOntologia(query: string, entradas: EntradaOntologia[]): EntradaOntologia[] {
  if (!query.trim() || !entradas.length) return [];
  const q = normalizarTermo(mascararNomesProprios(query, entradas));
  return entradas.filter((e) => e.matchNorms.some((n) => n && gatilhoValido(n, query) && contemTermo(q, n)));
}

/**
 * NOME PRÓPRIO NÃO É TERMO DO DOMÍNIO.
 *
 * QA de 16/12/2026: "quantas pessoas trabalham na Stefanini Data e Analytics?"
 * expandia para "Data de Nascimento", "Data Ponto", "People Analytics"; "na
 * Orbitall Atendimento de Campina Grande" para "Chamado Interno", "Atender
 * Chamado". Essas formas entram no ranqueamento das ferramentas e tiraram do
 * teto as de estrutura — justamente as que resolveriam o nome.
 *
 * Trecho Capitalizado logo depois de "na/da/do/em/empresa/filial…" é nome de
 * empresa, filial, cidade ou pessoa: sai do casamento. EXCEÇÃO: quando o trecho
 * inteiro É um termo cadastrado ("na Programação de Férias"), fica.
 */
const RX_NOME_PROPRIO =
  /\b(na|da|do|no|em|pela|pelo|empresa|filial|unidade|cidade)\s+([A-ZÀ-Þ][\wÀ-ÿ&.-]*(?:\s+(?:(?:e|de|da|do|dos|das|&)\s+)?[A-ZÀ-Þ0-9][\wÀ-ÿ&.-]*)*)/g;

/**
 * Sequência de 2+ palavras Capitalizadas fora do início — nome próprio mesmo sem
 * preposição. A pergunta chega REESCRITA ("colaboradores por localidade Campina
 * Grande Stefanini Data e Analytics") e aí não há "na" antes do nome (QA 16/12).
 */
const RX_SEQ_CAPITALIZADA =
  /(?<=\S\s+)([A-ZÀ-Þ][a-zà-ÿ0-9][\wÀ-ÿ&.-]*(?:\s+(?:(?:e|de|da|do|dos|das|&)\s+)?[A-ZÀ-Þ][a-zà-ÿ0-9][\wÀ-ÿ&.-]*)+)/g;
// Só Título ("Campina Grande"), não CAIXA ALTA: pergunta em caps lock não é nome próprio.

export function mascararNomesProprios(query: string, entradas: EntradaOntologia[]): string {
  const termos = new Set(entradas.flatMap((e) => e.matchNorms));
  const comPrep = mascararPorPrep(String(query ?? ""), termos);
  return comPrep.replace(RX_SEQ_CAPITALIZADA, (nome: string) => mascararTrecho("", nome, termos).trimStart());
}

function mascararTrecho(prep: string, nome: string, termos: Set<string>): string {
  const palavras = nome.split(/\s+/);
  for (let n = palavras.length; n >= 1; n--) {
    const prefixo = palavras.slice(0, n).join(" ");
    if (termos.has(normalizarTermo(prefixo))) return `${prep} ${prefixo}${" ".repeat(nome.length - prefixo.length)}`;
  }
  return `${prep} ${" ".repeat(nome.length)}`;
}

function mascararPorPrep(query: string, termos: Set<string>): string {
  // "do Banco de Horas do João Silva": o termo é o COMEÇO do trecho — fica o maior
  // prefixo que é termo cadastrado, o resto é mascarado (revisão de 16/12).
  return query.replace(RX_NOME_PROPRIO, (_todo, prep: string, nome: string) => mascararTrecho(prep, nome, termos));
}

/**
 * GATILHO QUE É PALAVRA VAZIA NÃO CASA.
 *
 * QA de 16/12/2026: toda pergunta em português tem "de", e a ontologia da base
 * tem uma coluna rotulada "De" (e "ME", "OS", "Por", "10"). Resultado medido nos
 * traces: "quem tá de férias na w3haus" expandia para `HORA_NOT_INI`, `SAL_INF`,
 * `REVEZA_DE`; "receita de bolo" casava "Matrícula Exceção". Essas formas entram
 * no ranqueamento das ferramentas e empurram para fora do teto as que importam.
 *
 * Sigla legítima de 2 letras ("OS" = ordem de serviço, "ME") continua valendo
 * quando a pessoa a escreve em MAIÚSCULAS — é assim que se escreve sigla.
 */
const GATILHO_VAZIO = new Set(
  "a o e de da do das dos em no na nos nas um uma os as ao aos me te se lhe por para com sem ate ja vc que ou mas pra pro".split(" "),
);

function gatilhoValido(norm: string, queryOriginal: string): boolean {
  if (/^\d+$/.test(norm)) return false;
  if (!GATILHO_VAZIO.has(norm)) return true;
  // Caps lock (comum em quem vem do APEX): "QUEM ESTA DE FERIAS" não tem sigla
  // nenhuma. Revisão de 16/12. Sigla só vale numa pergunta de caixa mista.
  const letras = queryOriginal.replace(/[^A-Za-zÀ-ÿ]/g, "");
  const maiusculas = letras.replace(/[^A-ZÀ-Þ]/g, "").length;
  if (!letras.length || maiusculas / letras.length >= 0.5) return false;
  const sigla = norm.toUpperCase();
  return new RegExp(`(^|[^A-Za-z0-9])${sigla}([^A-Za-z0-9]|$)`).test(queryOriginal);
}

/**
 * Formas (termo + sinônimos) dos conceitos CASADOS na pergunta, ORDENADAS por
 * relevância — PURA, coberta por teste. Base da expansão léxica, da vetorial e
 * do boost, e todas as três CORTAM (12, 6 e 12). Quem decide o corte é esta
 * ordem, então ela é a decisão, não um detalhe de apresentação.
 *
 * O defeito que isto conserta não era falta de ranking — era pior: as formas
 * saíam achatadas CONCEITO A CONCEITO. Um conceito com 20 sinônimos comia as 12
 * vagas inteiras e o conceito seguinte, que podia ser o relevante, não entrava
 * nenhuma vez. Medido em 20/08/2026: 65 formas casadas truncadas para 12.
 *
 * Duas regras, nesta ordem:
 *
 * 1. CONCEITOS ordenados pelo gatilho mais LONGO que casou na pergunta. Casar
 *    "banco de horas" é um casamento mais específico que casar "horas", e o
 *    conceito por trás dele merece a vaga primeiro. Empate resolvido pelo termo
 *    canônico em ordem alfabética — não por acaso: a ordem que vem do banco não
 *    é estável, e um vetor de busca que muda sozinho entre execuções é um bug
 *    que ninguém consegue reproduzir.
 *
 * 2. RODÍZIO entre eles: primeiro o termo canônico de CADA conceito, depois o
 *    1º sinônimo de cada, e assim por diante. Assim todo conceito casado tem
 *    representação antes de qualquer conceito ganhar o seu quinto sinônimo.
 */
export function formasCasadas(query: string, entradas: EntradaOntologia[]): string[] {
  return ordenarFormas(query, casarOntologia(query, entradas));
}

/** O ranking em si, para quem já pagou o `casarOntologia` (ver `expandirConsulta`). */
function ordenarFormas(query: string, casadas: EntradaOntologia[]): string[] {
  const q = normalizarTermo(query);
  const conceitos = casadas
    .map((e) => ({
      forms: e.forms.map((f) => f.trim()).filter(Boolean),
      peso: Math.max(0, ...e.matchNorms.filter((n) => n && contemTermo(q, n)).map((n) => n.length)),
    }))
    .filter((c) => c.forms.length > 0)
    .sort((a, b) => b.peso - a.peso || (a.forms[0] ?? "").localeCompare(b.forms[0] ?? "", "pt"));

  const out = new Set<string>();
  const maisFormas = Math.max(0, ...conceitos.map((c) => c.forms.length));
  for (let i = 0; i < maisFormas; i++) {
    for (const c of conceitos) if (c.forms[i]) out.add(c.forms[i]!);
  }
  return [...out];
}

/**
 * Expansão LÉXICA PURA — coberta por teste. Devolve a consulta no formato do
 * `websearch_to_tsquery` (`pergunta or "termo" or "sinônimo"`), ou a própria
 * pergunta quando nada casa.
 */
export function expandirComOntologia(query: string, entradas: EntradaOntologia[]): string {
  const extras = formasCasadas(query, entradas);
  if (!extras.length) return query;
  // Aspas tratam multi-palavra como frase e evitam injeção de operador; limite
  // para não montar um tsquery gigante.
  const frases = extras.slice(0, 12).map((f) => `"${f.replace(/"/g, "")}"`);
  return `${query} or ${frases.join(" or ")}`;
}

/**
 * Enriquece a pergunta para o EMBEDDING com as formas casadas da ontologia — a
 * pergunta primeiro (mantém a intenção), depois os sinônimos, um por linha.
 * Assim a busca SEMÂNTICA também acha o conteúdo quando as palavras exatas
 * diferem (antes só a léxica ganhava a expansão). Sem casamento → pergunta crua.
 */
export function enriquecerParaVetor(query: string, entradas: EntradaOntologia[]): string {
  const extras = formasCasadas(query, entradas);
  if (!extras.length) return query;
  return `${query}\n${extras.slice(0, 6).join("\n")}`;
}

/**
 * Cache curto por conjunto de espaços (+ base, quando houver) — está no caminho
 * de TODA busca.
 *
 * ── A CHAVE É O `base_id`, NUNCA O CÓDIGO ─────────────────────────────────────
 * Ela já foi montada com `base.trim().toLowerCase()`, e isso era um TERCEIRO
 * critério de "que cliente é este", ao lado dos dois que o banco usa. O `.trim()`
 * do JavaScript apara todo branco Unicode (U+FEFF, U+000B, U+000C, U+2028,
 * U+2029, U+2000–U+200A, U+3000 e mais); o `public.codigo_normalizado` apara
 * CINCO caracteres. `ai_bases.base_code` não tem restrição de formato além de não
 * ser vazio, então `acme` e `acme﻿` coexistem legalmente — o BOM não é
 * aparado pelo banco, os dois `codigo_normalizado` diferem e os dois índices
 * únicos aceitam as duas linhas.
 *
 * O que isso produzia: o turno da segunda base resolvia o `base_id` dela certo,
 * carregava os termos dela e gravava sob a chave `acme`; o turno da PRIMEIRA
 * base, com os mesmos espaços e o mesmo idioma (o caso comum, porque os clientes
 * compartilham a documentação global), lia aquela entrada e recebia o jargão
 * interno do vizinho por até 60 segundos, em `expandirComOntologia` e em
 * `enriquecerParaVetor`. Este `Map` é de MÓDULO: ele é um só para o processo
 * Node inteiro, atravessando clientes.
 *
 * É a mesma classe do defeito de branco que a tarefa 12 fechou em SQL, agora numa
 * chave de cache. A lição, e ela vale para o próximo lugar que precise decidir de
 * quem é o turno: **quem decide "que cliente é este" usa UM critério, e o
 * canônico é o id** — o mesmo valor que a cerca de propriedade usa. Código é
 * entrada do usuário; id é identidade.
 */
const cache = new Map<string, { at: number; data: EntradaOntologia[] }>();
const TTL_MS = 60_000;

/**
 * Código → `base_id`, cacheado pelo código CRU.
 *
 * Existe para o id-na-chave não custar uma ida ao banco a cada busca: resolver
 * antes de montar a chave significa resolver também nos acertos do cache, e a
 * ontologia está no caminho de TODA consulta.
 *
 * A chave é o código **exatamente como chegou** — sem `trim()`, sem
 * `toLowerCase()`. Normalizar aqui reintroduziria o defeito um nível acima: dois
 * códigos que o banco considera DISTINTOS voltariam a compartilhar uma entrada, e
 * o primeiro a resolver entregaria o id dele ao segundo. O preço de não
 * normalizar é uma chamada extra quando o mesmo cliente chega com bytes
 * diferentes (`ACME` e `acme`); o preço de normalizar seria o vazamento.
 *
 * Entra o que o banco RESPONDEU — inclusive "não existe base com esse código",
 * que é estado de dado e poupa uma RPC por turno de quem manda um `p_base` que
 * não casa nada. Erro de LEITURA não entra: colar 60 s de "sem base" numa queda
 * momentânea do banco tiraria o vocabulário do cliente sem ninguém pedir.
 */
const cacheIdDaBase = new Map<string, { at: number; id: string | null }>();

/** Idioma canônico da ontologia (as linhas em `ontology_terms`/`aliases`). */
export const IDIOMA_CANONICO = "pt";

/** Normaliza o idioma pedido; `null` = usar só o canônico (PT). */
function idiomaAtivo(lang?: string | null): string | null {
  const l = (lang ?? "").trim().toLowerCase();
  return l && l !== IDIOMA_CANONICO ? l : null;
}

/**
 * Entradas da ontologia de um conjunto de espaços (cacheado). Exportada para quem
 * precisa decidir POR CONCEITO — ex.: o enriquecimento do embedding de ferramenta,
 * que descarta conceito disparado por termo genérico/curto demais.
 */
export async function entradasOntologia(supabase: DbClient, spaceIds: string[], lang?: string | null): Promise<EntradaOntologia[]> {
  return carregarOntologia(supabase, spaceIds, lang);
}

/**
 * Resolução de uma base: o id, e se a leitura FALHOU.
 *
 * Os dois casos são distintos porque só um deles pode ser cacheado. "Respondeu
 * que não existe" é estado de dado e vale por 60 s; "o banco caiu" não pode
 * grudar, senão uma queda momentânea vira uma janela sem vocabulário de cliente.
 */
type ResolucaoDaBase = { id: string | null; falhou: boolean };

/**
 * O id da base cujo `base_code` bate com este código — ou `null`.
 *
 * `public.bases_do_codigo(text)` é a MESMA comparação que a cerca de
 * propriedade do RAG usa em `p_base` (`public.codigo_normalizado`, que apara os
 * cinco brancos de `allowlist_casa`, o NBSP incluído). Resolver aqui com
 * `ilike`, como `tool-catalog.ts` faz, divergiria em dois pontos: `%` e `_` no
 * código viram curinga, e o lado da COLUNA não é aparado. Vocabulário e cerca
 * têm de casar a base pelo mesmo critério, senão um turno pega o arquivo do
 * cliente e não pega o vocabulário dele (ou o contrário).
 *
 * ── O CÓDIGO VAI CRU, E O `.trim()` QUE ESTAVA AQUI ERA UM QUARTO CRITÉRIO ────
 * Este parâmetro chegava aparado por `String.prototype.trim()`, e aquele é um
 * critério DIFERENTE do `btrim` de cinco caracteres do `codigo_normalizado`: o do
 * JavaScript apara todo branco Unicode, o BOM (U+FEFF) incluído. Com os códigos
 * `acme` e `acme﻿` coexistindo legalmente — o CHECK `ai_bases_codigo_nao_branco`
 * usa `codigo_normalizado`, que não apara o BOM —, o segundo era aparado aqui
 * para `acme` e resolvia o id do PRIMEIRO, enquanto a cerca de propriedade,
 * comparando pelo critério do banco, continuava no segundo. Vocabulário de um
 * cliente com o arquivo de outro, exatamente o que o parágrafo acima promete não
 * acontecer. Agora quem decide é a função do banco, e num lugar só.
 *
 * Código vazio (`""`) é o único atalho: aí não há o que resolver e a RPC não é
 * emitida. Um código que só o JavaScript considera branco (`"﻿"`) PODE existir em
 * `ai_bases`, então ele segue para a RPC como qualquer outro.
 *
 * O `as unknown as SupabaseClient` existe porque `src/lib/database.types.ts`
 * ainda não foi regerado: ele não conhece esta função nem a coluna `base_id`
 * (conferido contra o banco em 26/09). Mesma fronteira declarada que
 * `arquivos-da-base.ts` usa com `.filter("base_id", ...)`, e num lugar só.
 */
async function idDaBase(supabase: DbClient, baseCode: string): Promise<ResolucaoDaBase> {
  if (baseCode === "") return { id: null, falhou: false };
  const { data, error } = await (supabase as unknown as SupabaseClient).rpc("bases_do_codigo", {
    p_base: baseCode,
  });
  if (error) {
    // Log OBRIGATÓRIO: sem ele, "este cliente não tem vocabulário próprio" e "a
    // leitura da base falhou" produzem a MESMA consulta sem expansão, e não há
    // como distinguir os dois de fora. Mesma regra de `escopo-da-base.ts`.
    console.error(`[ontology] não deu para resolver a base "${baseCode}", seguindo só com a ontologia dos espaços:`, error.message);
    return { id: null, falhou: true };
  }
  // `setof uuid` chega como lista de escalares. Mais de uma linha é impossível
  // hoje (índice único sobre `codigo_normalizado(base_code)`) e, se acontecesse,
  // escolher uma no escuro seria pior que não expandir.
  const ids = (Array.isArray(data) ? data : []).map((x) => String(x)).filter(Boolean);
  if (ids.length > 1) {
    console.error(`[ontology] o código "${baseCode}" resolveu ${ids.length} bases — nenhuma expansão por base neste turno.`);
    return { id: null, falhou: false };
  }
  return { id: ids[0] ?? null, falhou: false };
}

/** `idDaBase` com o cache curto de `cacheIdDaBase` — ver o comentário dele. */
async function idDaBaseCacheado(supabase: DbClient, baseCode: string): Promise<string | null> {
  const hit = cacheIdDaBase.get(baseCode);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.id;
  const r = await idDaBase(supabase, baseCode);
  if (!r.falhou) cacheIdDaBase.set(baseCode, { at: Date.now(), id: r.id });
  return r.id;
}

/**
 * @param baseCode Base do turno (`p_base`), quando houver. Os termos DELA são
 * UNIDOS aos dos espaços — nunca substituem nenhum. Sem base, nem a resolução do
 * id nem a segunda consulta são emitidas, e a chave de cache é a de sempre: o
 * caminho do portal e do Cmd+K fica idêntico, e é isso que o `eval-rag` mede.
 */
async function carregarOntologia(
  supabase: DbClient,
  spaceIds: string[],
  lang?: string | null,
  baseCode?: string | null,
): Promise<EntradaOntologia[]> {
  const idioma = idiomaAtivo(lang);
  const base = baseCode ?? "";
  /*
    O DONO SE RESOLVE ANTES DA CHAVE, e a chave leva o `base_id`.

    Ordem invertida de propósito: a chave não pode se parecer com o código, ela
    tem de SER a identidade que a cerca de propriedade usa. Ver `cache` acima para
    o que a versão anterior (`base.trim().toLowerCase()`) entregava a quem.

    O segmento da base só ENTRA quando um id foi resolvido: assim a chave do
    caminho sem base continua byte a byte a de antes desta rodada — e um turno cuja
    resolução FALHOU passa a compartilhar aquela mesma entrada, o que é correto,
    porque sem id a lista carregada é exatamente a dos espaços e nenhum termo de
    cliente entra nela.

    `base` não é aparado aqui: quem apara é o `codigo_normalizado` dentro de
    `bases_do_codigo`, que é o critério do banco. Aparar antes seria repor o
    terceiro critério em outro lugar — ver `idDaBase`.
  */
  const baseId = await idDaBaseCacheado(supabase, base);
  const chave = [...spaceIds].sort().join(",") + "|" + (idioma ?? IDIOMA_CANONICO) + (baseId ? `|base:${baseId}` : "");
  const hit = cache.get(chave);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;

  // HERANÇA: uma documentação-cliente reaproveita a ontologia do espaço-PAI
  // (`parent_space_id`), assim como já reaproveita os embeddings do pai. Sem
  // isto, o chatbot da herdada ficaria sem a ontologia do global.
  const alvos = new Set(spaceIds);
  const { data: espacos } = await supabase
    .from("spaces")
    .select("id, parent_space_id")
    .in("id", spaceIds);
  for (const s of espacos ?? []) if (s.parent_space_id) alvos.add(s.parent_space_id);

  // PAGINAR: o PostgREST devolve no máximo 1.000 linhas por resposta, em
  // silêncio. Medido em 20/08/2026: 5.569 termos no banco, **1.014 chegando à
  // busca** — 82% da ontologia simplesmente não existia para o chatbot, e nada
  // no comportamento denunciava isso. O sintoma não era erro, era ausência: o
  // sinônimo do cliente não expandia a consulta, o vínculo termo→artigo nunca
  // disparava, e cada caso parecia um termo mal cadastrado.
  //
  // É a mesma armadilha que já fez artigo "subir para a raiz" na árvore de
  // conteúdo (ver `fetchAllPaged`). A ordem precisa ser TOTAL e estável, senão
  // as fatias pulam ou repetem linhas na fronteira.
  type LinhaDeTermo = { id: string; term: string; term_norm: string; node_id: string | null };
  const termos = await fetchAllPaged<LinhaDeTermo>(
    (de, ate) =>
      supabase
        .from("ontology_terms")
        .select("id, term, term_norm, node_id")
        .in("space_id", [...alvos])
        .order("id")
        .range(de, ate),
  );

  /*
    ── O VOCABULÁRIO DO CLIENTE SOMA AO GLOBAL, E NUNCA ENTRA NELE ──────────

    Dois conjuntos, duas consultas, e a união em memória:

      · termo de ESPAÇO (`space_id`) — a documentação da Natcorp, compartilhada;
      · termo de BASE (`base_id`) — o jargão daquele cliente, só dele.

    O CHECK `ontology_terms_um_dono` garante que nenhuma linha tem os dois, e a
    consulta de base filtra por UM `base_id` resolvido da sessão. Então o termo
    do cliente A não tem caminho para a expansão do cliente B nem para a de quem
    lê a documentação sem base: nenhuma das duas consultas o alcança.

    SOMA, não substituição — o precedente é o roteamento de ferramentas, que
    toma o MAX entre o vetor por base e o global e nunca rebaixa. Se o cliente
    tem sinônimo para um termo que o global também tem, os DOIS valem: as duas
    entradas ficam na lista e `formasCasadas` ordena as duas (o rodízio dá vaga a
    cada conceito antes de qualquer um ganhar o quinto sinônimo).

    SEM BASE, NADA MUDA: sem `base` nem o id é resolvido nem a consulta abaixo é
    emitida, e o resultado é exatamente o de antes desta rodada — o que o
    `eval-rag` afirma.

    `.filter("base_id", ...)` e não `.eq()`: o tipo gerado ainda não conhece a
    coluna (ver `idDaBase`), e `filter` aceita nome de coluna fora do tipo sem
    `as never`. Pagina igual, pela mesma razão do comentário acima — o teto de
    1.000 linhas do PostgREST é silencioso.
  */
  if (baseId) {
    const daBase = await fetchAllPaged<LinhaDeTermo>(
      (de, ate) =>
        supabase
          .from("ontology_terms")
          .select("id, term, term_norm, node_id")
          .filter("base_id", "eq", baseId)
          .order("id")
          .range(de, ate),
    );
    termos.push(...daBase);
  }

  const ids = termos.map((t) => t.id);

  // `.in()` em fatias: centenas de UUIDs numa URL só estouram o limite do
  // PostgREST. Cada fatia também pagina: 200 termos com muitos sinônimos passam
  // das 1.000 linhas, e o corte silencioso apagaria justamente os sinônimos dos
  // conceitos mais ricos.
  const aliasPorTermo = new Map<string, { alias: string; alias_norm: string }[]>();
  for (let i = 0; i < ids.length; i += 200) {
    const fatia = ids.slice(i, i + 200);
    const aliases = await fetchAllPaged<{ term_id: string; alias: string; alias_norm: string }>(
      (de, ate) =>
        supabase
          .from("ontology_aliases")
          .select("term_id, alias, alias_norm")
          .in("term_id", fatia)
          .order("id")
          .range(de, ate),
    );
    for (const a of aliases) {
      const lista = aliasPorTermo.get(a.term_id) ?? [];
      lista.push({ alias: a.alias, alias_norm: a.alias_norm });
      aliasPorTermo.set(a.term_id, lista);
    }
  }

  // MULTILÍNGUE: no idioma ativo, UNE as formas traduzidas às PT (canônicas) em cada
  // entrada → ponte cross-lingual: o usuário digita na língua dele e a expansão inclui
  // TAMBÉM o termo canônico, achando o conteúdo mesmo que o doc esteja em PT. Os sinônimos
  // traduzidos vêm numa lista jsonb do termo (normalizada aqui na leitura).
  const termTrad = new Map<string, { term: string; term_norm: string; aliases: string[] }>();
  if (idioma && ids.length) {
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await supabase
        .from("ontology_translations")
        .select("term_id, term, term_norm, aliases")
        .eq("lang", idioma)
        .in("term_id", ids.slice(i, i + 200));
      for (const tr of data ?? []) {
        const aliases = Array.isArray(tr.aliases) ? (tr.aliases as unknown[]).map((a) => String(a).trim()).filter(Boolean) : [];
        termTrad.set(tr.term_id, { term: tr.term, term_norm: tr.term_norm, aliases });
      }
    }
  }

  const data: EntradaOntologia[] = termos.map((t) => {
    const al = aliasPorTermo.get(t.id) ?? [];
    const matchNorms = [t.term_norm, ...al.map((a) => a.alias_norm)];
    const forms = [t.term, ...al.map((a) => a.alias)];
    if (idioma) {
      const tt = termTrad.get(t.id);
      if (tt) {
        matchNorms.push(tt.term_norm, ...tt.aliases.map((a) => normalizarTermo(a)));
        forms.push(tt.term, ...tt.aliases);
      }
    }
    return {
      matchNorms: [...new Set(matchNorms.filter(Boolean))],
      forms: [...new Set(forms.filter(Boolean))],
      nodeId: t.node_id ?? null,
    };
  });
  // PISO de vocabulário de RH: numa base sem ontologia cadastrada, "holerite" e
  // "espelho de ponto" não casavam com nada. Entra DEPOIS e só onde não conflita —
  // o termo do cliente sempre vence. Como tudo abaixo (glossário, expansão léxica,
  // expansão vetorial, `formasExpandidas`) consome esta lista, herdam de graça.
  const comPiso = mesclarPiso(data, VOCABULARIO_RH, normalizarTermo, (matchNorms, forms) => ({
    matchNorms, forms, nodeId: null,
  }));
  cache.set(chave, { at: Date.now(), data: comPiso });
  return comPiso;
}

/** Palavras vazias PT — não ajudam a casar termos do domínio. */
const STOP = new Set(
  "a o e de da do das dos em no na nos nas um uma uns umas para por com que se ao aos como qual quais onde quando quanto quantos meu minha como fazer faco quero gostaria preciso tem ter sobre isso esse essa este esta pelo pela ate sem mais menos ja nao sim voce vc".split(
    " ",
  ),
);

/** Palavras significativas (3+ letras, sem stopwords) — PURA. */
export function palavrasSignificativas(s: string): string[] {
  return normalizarTermo(s)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

/** O termo (norma) tem alguma palavra relacionada às da consulta (substring) — PURA. */
export function termoRelacionado(termNorm: string, palavras: string[]): boolean {
  const ws = termNorm.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  return ws.some((w) => palavras.some((q) => w.includes(q) || q.includes(w)));
}

/**
 * VOCABULÁRIO candidato da documentação para uma consulta — termos canônicos +
 * sinônimos cujas palavras se PARECEM com as da pergunta (casamento fuzzy em
 * memória, reusa o cache de `carregarOntologia`). Diferente do glossário: casa
 * por PEDAÇO de palavra, então surge o termo certo mesmo quando o usuário
 * escreveu coloquial/parcial ("ferias" → "Programação de Férias"). Alimenta a
 * REESCRITA da consulta. `""` se nada aproximar ou em falha.
 */
export async function vocabularioProximo(
  supabase: DbClient,
  spaceIds: string[],
  query: string,
  max = 15,
  lang?: string | null,
  baseCode?: string | null,
): Promise<string> {
  if (!spaceIds.length || !palavrasSignificativas(query).length) return "";
  try {
    const entradas = await carregarOntologia(supabase, spaceIds, lang, baseCode);
    // Nome de empresa/cidade/pessoa não vira vocabulário (ver `mascararNomesProprios`).
    const palavras = palavrasSignificativas(mascararNomesProprios(query, entradas));
    if (!palavras.length) return "";
    // 18/12/2026 (QA): com ~5,5 mil termos, os 15 primeiros NA ORDEM DO BANCO enchiam a lista com parentes
    // distantes ("ferias" puxava qualquer termo com "feria" dentro). Agora cada termo ganha uma força — palavra
    // INTEIRA da pergunta vale 2, pedaço vale 1 — e entram os mais fortes.
    const forca = (e: (typeof entradas)[number]): number => {
      let f = 0;
      for (const n of e.matchNorms) {
        const ws = n.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
        for (const q of palavras) f += ws.includes(q) ? 2 : ws.some((w) => w.includes(q) || q.includes(w)) ? 1 : 0;
      }
      return f;
    };
    const candidatos = entradas
      .filter((e) => e.matchNorms.some((n) => termoRelacionado(n, palavras)))
      .map((e, i) => ({ e, f: forca(e), i }))
      .sort((a, b) => b.f - a.f || a.i - b.i);
    const out: string[] = [];
    const vistos = new Set<string>();
    for (const { e } of candidatos) {
      if (out.length >= max) break;
      const canon = e.forms[0]?.trim();
      if (!canon || vistos.has(canon)) continue;
      vistos.add(canon);
      const sins = e.forms.slice(1, 5).map((f) => f.trim()).filter(Boolean);
      out.push(sins.length ? `${canon} (${sins.join(", ")})` : canon);
    }
    return out.join("; ");
  } catch {
    return "";
  }
}

/**
 * GLOSSÁRIO dos termos do domínio CASADOS na consulta — "Nota Fiscal (NF, NF-e);
 * Chamado (ticket)". Serve para a IA de CRIAÇÃO (Estúdio/chat do editor) usar o
 * vocabulário canônico da documentação. `""` se nada casar ou em qualquer falha.
 */
export async function glossarioCasado(
  supabase: DbClient,
  spaceIds: string[],
  query: string,
  max = 12,
  lang?: string | null,
  baseCode?: string | null,
): Promise<string> {
  if (!spaceIds.length || !query.trim()) return "";
  try {
    const entradas = await carregarOntologia(supabase, spaceIds, lang, baseCode);
    const casadas = casarOntologia(query, entradas);
    if (!casadas.length) return "";
    return casadas
      .slice(0, max)
      .map((e) => {
        const [canon, ...sins] = e.forms;
        return sins.length ? `${canon} (${sins.slice(0, 6).join(", ")})` : canon;
      })
      .filter(Boolean)
      .join("; ");
  } catch {
    return "";
  }
}

/**
 * Carrega a ontologia dos espaços (+ da base do turno, quando houver) e expande
 * a consulta léxica. Degrada para a pergunta original em qualquer falha — a
 * busca nunca pode quebrar por causa da ontologia.
 */
export async function expandirConsultaLexica(
  supabase: DbClient,
  spaceIds: string[],
  query: string,
  lang?: string | null,
  baseCode?: string | null,
): Promise<string> {
  if ((!spaceIds.length && !baseCode) || !query.trim()) return query;
  try {
    const entradas = await carregarOntologia(supabase, spaceIds, lang, baseCode);
    return expandirComOntologia(query, entradas);
  } catch {
    return query;
  }
}

/**
 * Formas (termo canônico + sinônimos) dos conceitos da ontologia CASADOS na
 * mensagem. Serve para ASSOCIAR os termos da frase ao vocabulário do espaço —
 * colunas/labels da tela e nomes/descrições das tools — mesmo quando o usuário
 * usa outra palavra. Degrada para [] em qualquer falha (nunca quebra o chat).
 */
export async function formasExpandidas(supabase: DbClient, spaceIds: string[], query: string, lang?: string | null, baseCode?: string | null): Promise<string[]> {
  if (!spaceIds.length || !query.trim()) return [];
  try {
    const entradas = await carregarOntologia(supabase, spaceIds, lang, baseCode);
    return formasCasadas(query, entradas);
  } catch {
    return [];
  }
}

/**
 * Carrega a ontologia UMA vez e devolve as DUAS consultas expandidas: a `lexica`
 * (tsquery com os sinônimos em OR) e a `vetor` (pergunta enriquecida com os
 * sinônimos, para o embedding). Degrada para a pergunta original em qualquer
 * falha — a busca nunca pode quebrar por causa da ontologia.
 *
 * `baseCode` (o `p_base` do turno) SOMA o vocabulário daquele cliente ao dos
 * espaços; sem ele o comportamento é idêntico ao de antes — ver
 * `carregarOntologia`.
 */
export async function expandirConsulta(
  supabase: DbClient,
  spaceIds: string[],
  query: string,
  lang?: string | null,
  baseCode?: string | null,
): Promise<{ lexica: string; vetor: string; boost: string | null; responsaveis: string[] }> {
  const vazio = { lexica: query, vetor: query, boost: null, responsaveis: [] as string[] };
  if ((!spaceIds.length && !baseCode) || !query.trim()) return vazio;
  try {
    const entradas = await carregarOntologia(supabase, spaceIds, lang, baseCode);
    const casadas = casarOntologia(query, entradas);
    if (!casadas.length) return vazio;
    // Mesma ordenação de `formasCasadas` — reaproveitando o `casarOntologia`
    // que já foi pago acima, já que `responsaveis` também precisa dele.
    const formas = ordenarFormas(query, casadas);
    const frases = formas.slice(0, 12).map((f) => `"${f.replace(/"/g, "")}"`);
    const responsaveis = [
      ...new Set(casadas.map((e) => e.nodeId).filter((x): x is string => !!x)),
    ];
    return {
      lexica: `${query} or ${frases.join(" or ")}`,
      vetor: `${query}\n${formas.slice(0, 6).join("\n")}`,
      // tsquery só das formas — o 4º sinal (boost) da fusão no RPC.
      boost: frases.join(" or "),
      responsaveis,
    };
  } catch {
    return vazio;
  }
}

/**
 * Glossário PT→idioma dos termos do espaço (termo canônico + tradução), para dar
 * CONSISTÊNCIA à tradução da UI (XLIFF): a interface e o chatbot usam o mesmo termo.
 * `[]` quando o idioma ainda não tem traduções. Server-side.
 */
export async function glossarioParaTraducao(
  supabase: DbClient,
  spaceId: string,
  lang: string,
): Promise<{ pt: string; alvo: string }[]> {
  const { data: termos } = await supabase.from("ontology_terms").select("id, term").eq("space_id", spaceId);
  const lista = termos ?? [];
  const ids = lista.map((t) => t.id);
  const trad = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase
      .from("ontology_translations")
      .select("term_id, term")
      .eq("lang", lang)
      .in("term_id", ids.slice(i, i + 200));
    for (const r of data ?? []) trad.set(r.term_id, r.term);
  }
  return lista.filter((t) => trad.has(t.id)).map((t) => ({ pt: t.term, alvo: trad.get(t.id)! }));
}
