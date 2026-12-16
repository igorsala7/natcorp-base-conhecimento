/**
 * RESPOSTA COM CARA DE DADO OFICIAL, SEM NENHUMA CONSULTA NO TURNO.
 *
 * QA de 15/12/2026 (stefanini-dev): três turnos responderam com tabela, com os
 * botões Salvar/CSV/Gráfico, sem chamar ferramenta nenhuma. Os nomes e números não
 * existiam no banco (20 centros de custo contra 1 410; 4 benefícios contra 8; 10
 * afastados contra 25). O usuário de RH não tem como distinguir isso de dado real,
 * e pode exportar.
 *
 * Isto não pede honestidade ao modelo: a verificação é do servidor e é binária.
 * Pedido de dado + nenhuma consulta + texto com forma de dado = a resposta não sai.
 *
 * O detector é de propósito estreito (tabela, lista com números, contagem de
 * pessoas/registros). Passo a passo, orientação e pergunta de esclarecimento
 * passam. Falso negativo aqui é o estado de hoje; falso positivo troca uma
 * resposta por um "não consegui consultar", que é recuperável.
 *
 * Puro e sem IO.
 */

/** Tabela Markdown com cabeçalho, separador e pelo menos 2 linhas de corpo. */
function temTabela(t: string): boolean {
  const linhas = t.split("\n").map((l) => l.trim());
  const sep = linhas.findIndex((l) => /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(l));
  if (sep < 1) return false;
  let corpo = 0;
  for (let i = sep + 1; i < linhas.length && /^\|.*\|$/.test(linhas[i]!); i++) corpo++;
  return corpo >= 2;
}

/** 3+ itens de lista com dígito (código, data, quantidade, valor). */
function temListaComNumeros(t: string): boolean {
  const itens = t.split("\n").filter((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l));
  const comNumero = itens.filter((l) => /\d/.test(l.replace(/^\s*\d+[.)]\s+/, "")));
  return comNumero.length >= 3;
}

const RX_CONTAGEM =
  /\b\d[\d.]*\s+(colaborador|funcion[aá]ri|pessoa|empregad|afastad|ativo|desligad|admitid|aniversariante|centros? de custo|benef[ií]cio|registro|filia|empresa|cargo|vaga|dependente)/i;

/** O texto tem FORMA de dado consultado no sistema? */
export function pareceDadoDoSistema(texto: string): boolean {
  const t = String(texto ?? "");
  // Percentual e indicador também são dado ("turnover de 33,6%", inventado sem consulta).
  return temTabela(t) || temListaComNumeros(t) || RX_CONTAGEM.test(t) || /\d+(?:,\d+)?\s?%/.test(t);
}

export type AvaliacaoSemFonte = { bloquear: boolean; motivo: string | null };

export function avaliarRespostaSemFonte(i: {
  texto: string;
  /** O classificador do turno leu a pergunta como pedido de DADO. */
  precisaDados: boolean;
  /** Alguma ferramenta foi chamada no turno (integração, consulta de dataset ou tela). */
  chamouFerramenta: boolean;
  /** O turno trouxe tabelas da TELA do usuário — o modelo pode responder delas. */
  temDadosDeTela: boolean;
}): AvaliacaoSemFonte {
  if (!i.precisaDados) return { bloquear: false, motivo: null };
  if (i.chamouFerramenta) return { bloquear: false, motivo: null };
  if (i.temDadosDeTela) return { bloquear: false, motivo: null };
  if (!pareceDadoDoSistema(i.texto)) return { bloquear: false, motivo: null };
  return { bloquear: true, motivo: "pedido de dado respondido com tabela/número sem nenhuma consulta no turno" };
}

/** O que o usuário vê no lugar. Sem número, sem tabela — e com o próximo passo. */
export const RESPOSTA_SEM_FONTE =
  "Não consegui consultar esse dado no sistema agora, então prefiro não apresentar números ou listas que eu não " +
  "tenha confirmado. Você pode tentar de novo informando a empresa, a filial ou a matrícula, ou me dizer em qual " +
  "tela isso aparece.";

/**
 * NÚMERO SEM ORIGEM — a trava que vale também COM tela.
 *
 * QA de repetição, 16/12/2026 (pergunta 2, "os 5 cargos com mais gente"): a
 * resposta veio em tabela — 38, 27, 19, 14, 11 — sem NENHUMA chamada de
 * ferramenta. Real: 15, 12, 9, 7, 7. A trava acima não disparou porque no Painel
 * do Operador sempre há contexto de tela, e "tem tela" a desligava.
 *
 * Esta não pergunta se havia tela: pergunta se OS NÚMEROS estão em algum lugar
 * que o modelo viu — tela, datasets da conversa, documentação, histórico, a
 * própria pergunta. Número que não está em lugar nenhum foi inventado.
 * Datas, anos e números de um dígito ficam de fora (alto ruído, baixo risco).
 */
const RX_NUM = /(?<![\d/.,])\d{1,3}(?:\.\d{3})+(?:,\d+)?(?![\d/])|(?<![\d/.,])\d{2,}(?:,\d+)?(?![\d/])/g;

function normalizarNum(s: string): string {
  return s.replace(/\./g, "").replace(/,\d+$/, (m) => m); // 1.234 → 1234; mantém decimais
}

export function numerosSemOrigem(texto: string, corpus: string): string[] {
  const t = String(texto ?? "").replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, " ");
  const base = new Set((String(corpus ?? "").match(/\d[\d.,]*/g) ?? []).flatMap((x) => {
    const bruto = x.replace(/[.,]$/, "");
    const n = normalizarNum(bruto);
    // JSON traz decimal com ponto (33.6): guarda também a forma pt-BR (33,6).
    const comoBR = /^\d+\.\d+$/.test(bruto) ? [bruto.replace(".", ",")] : [];
    return [n, ...comoBR];
  }));
  const fora = new Set<string>();
  for (const m of t.matchAll(RX_NUM)) {
    const n = normalizarNum(m[0]);
    if (/^(19|20)\d{2}$/.test(n)) continue; // ano
    // Decimal só vale EXATO: "33,6%" não é validado por um "33" qualquer (QA 16/12, turnover inventado).
    const ok = n.includes(",") ? base.has(n) || base.has(n.replace(",", ".")) : base.has(n);
    if (!ok) fora.add(m[0]);
  }
  return [...fora];
}

/** Nota da passada de correção quando a resposta trouxe números sem origem. */
export function notaNumerosSemOrigem(nums: string[]): string {
  const quais = nums.length
    ? `números que NÃO vieram de nenhuma consulta nem de nada que você recebeu (${nums.slice(0, 6).join(", ")})`
    : "dados (nomes, cargos, valores, contagens) ou afirmações sobre o cadastro (\"o sistema retornou vazio\", \"não encontrei\") sem NENHUMA consulta neste turno";
  return (
    `Sua resposta trouxe ${quais}. ` +
    "Isso é dado inventado. Consulte AGORA a ferramenta certa e responda só com os números que ela devolver, sem " +
    "mencionar esta correção. Se não houver ferramenta para isso, diga em uma frase que não consegue consultar."
  );
}

/**
 * CONTAGEM SEM ORIGEM — mesmo quando houve consulta.
 *
 * QA de repetição (16/12/2026): "quantos em Campina Grande?" chamou a contagem,
 * recebeu o total de uma empresa (178) e respondeu "20 colaboradores". Houve
 * ferramenta, então a trava de "sem consulta" não olhava. Aqui só entram os
 * números ditos como QUANTIDADE ("20 colaboradores", "total de 1.235"): conta
 * derivada tem de ter passado por uma ferramenta de cálculo, cujo resultado
 * também está no corpus.
 */
const RX_NUM_CONTAGEM =
  /(\d{1,3}(?:\.\d{3})+|\d+)\s+(?:colaborador|funcion[aá]ri|pessoa|empregad|afastad|ativo|desligad|admitid|aniversariante|per[ií]odo|filia|empresa|registro|benef[ií]cio|dependente|vaga)|\btotal(?:\s+de)?\s*(?:de\s+)?:?\s*(\d{1,3}(?:\.\d{3})+|\d+)/gi;

export function contagensSemOrigem(texto: string, corpus: string): string[] {
  const base = new Set((String(corpus ?? "").match(/\d[\d.,]*/g) ?? []).map((x) => x.replace(/[.,]$/, "").replace(/\./g, "").replace(/,\d+$/, "")));
  const fora = new Set<string>();
  for (const m of String(texto ?? "").matchAll(RX_NUM_CONTAGEM)) {
    const bruto = m[1] ?? m[2] ?? "";
    const n = bruto.replace(/\./g, "");
    if (!n || n.length < 2) continue; // um dígito: ruído alto, risco baixo
    if (!base.has(n)) fora.add(bruto);
  }
  return [...fora];
}

export function notaContagemSemOrigem(nums: string[]): string {
  return (
    `Na sua resposta, a(s) quantidade(s) ${nums.slice(0, 6).join(", ")} NÃO aparece(m) em nenhum resultado das ` +
    "ferramentas deste turno. Refaça: obtenha o número com a ferramenta certa (contagem com o recorte pedido, ou " +
    "calcular/agregar_valores para somas) e responda só com números que vieram delas, sem mencionar esta correção."
  );
}

/**
 * CAMPO DE PESSOA SEM ORIGEM — o A1 de verdade (QA de repetição, 16/12/2026).
 *
 * A consulta devolveu a colaboradora certa: "Analista Administrativo Pl", CC
 * 1449, admissão 01/09/2009. A resposta disse "Analista de DP Jr", "DP –
 * Departamento Pessoal", admissão 10/05/2023 — o cargo do USUÁRIO LOGADO, que o
 * Painel do Operador mostra na própria home e por isso está no contexto de tela.
 * Tirar o bloco de dados do prompt não bastou: o dado vinha da tela.
 *
 * Verificação, não pedido: cada campo funcional dito na resposta (rótulo: valor,
 * em linha ou em tabela) e cada data têm de estar no que as ferramentas devolveram
 * NESTE turno. Puro.
 */
const ROTULOS_CAMPO = /^(cargo|fun[cç][aã]o|centro de custo|cc|data de admiss[aã]o|admiss[aã]o|admitid[ao] em|local de trabalho|filial|situa[cç][aã]o funcional|v[ií]nculo|unidade administrativa|sindicato)$/i;

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function datasDoCorpus(corpusNorm: string): Set<string> {
  const out = new Set<string>();
  for (const m of corpusNorm.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) out.add(`${m[3]}/${m[2]}/${m[1]}`);
  for (const m of corpusNorm.matchAll(/\b(\d{2})\/(\d{2})\/(\d{4})\b/g)) out.add(m[0]);
  return out;
}

export function camposSemOrigem(texto: string, corpus: string, hoje = new Date()): string[] {
  const c = semAcento(String(corpus ?? ""));
  const datas = datasDoCorpus(c);
  const dd = (n: number) => String(n).padStart(2, "0");
  datas.add(`${dd(hoje.getDate())}/${dd(hoje.getMonth() + 1)}/${hoje.getFullYear()}`);
  const fora: string[] = [];
  for (const linha of String(texto ?? "").split("\n")) {
    const l = linha.replace(/\*\*/g, "").trim();
    const m = l.match(/^[-*•]?\s*([^:|]{2,40}?)\s*[:|]\s*(.+?)\s*\|?$/);
    if (!m) continue;
    const rotulo = m[1]!.replace(/^\|\s*/, "").trim();
    if (!ROTULOS_CAMPO.test(rotulo)) continue;
    const valor = m[2]!.replace(/\(.*?\)/g, "").trim();
    const v = semAcento(valor);
    if (!v || /^\d{2}\/\d{2}\/\d{4}$/.test(v)) continue; // data: conferida abaixo
    const tokens = v.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
    if (tokens.length && !tokens.every((t) => c.includes(t))) fora.push(`${rotulo}: ${valor}`);
  }
  for (const m of String(texto ?? "").matchAll(/\b\d{2}\/\d{2}\/\d{4}\b/g)) if (!datas.has(m[0])) fora.push(m[0]);
  return [...new Set(fora)];
}

export function notaCamposSemOrigem(itens: string[]): string {
  return (
    `Na sua resposta, ${itens.slice(0, 6).map((i) => `"${i}"`).join(", ")} NÃO está(ão) no resultado das ferramentas ` +
    "deste turno. Pode ser dado de OUTRA pessoa (por exemplo, de quem está usando o sistema, que aparece na tela). " +
    "Refaça usando SOMENTE os campos que a consulta devolveu para a pessoa pedida; campo que não veio, diga que não veio. " +
    "Não mencione esta correção."
  );
}

/**
 * ALEGOU CONSULTAR SEM CONSULTAR (QA de repetição, 16/12/2026): "Não consegui
 * localizar a empresa W3haus — o sistema retornou vazio para esse nome", num
 * turno com ZERO chamadas. Não tem forma de dado, então as travas acima não viam;
 * mas é uma afirmação sobre o cadastro que ninguém consultou.
 */
const RX_ALEGA_CONSULTA =
  /\b(o sistema (retornou|devolveu|trouxe|n[aã]o (retornou|encontrou|trouxe))|retornou vazio|(n[aã]o )?(encontrei|localizei|achei) (nenhum|nenhuma|a empresa|o colaborador|a colaboradora|registro)|consultei|verifiquei (no|o) (sistema|cadastro)|n[aã]o (consta|h[aá] registro)|no cadastro (n[aã]o|h[aá]))/i;

export function alegaConsulta(texto: string): boolean {
  return RX_ALEGA_CONSULTA.test(String(texto ?? ""));
}
