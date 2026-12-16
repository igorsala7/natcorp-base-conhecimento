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
  return temTabela(t) || temListaComNumeros(t) || RX_CONTAGEM.test(t);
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
    const n = normalizarNum(x.replace(/[.,]$/, ""));
    return [n, n.replace(/,\d+$/, "")];
  }));
  const fora = new Set<string>();
  for (const m of t.matchAll(RX_NUM)) {
    const n = normalizarNum(m[0]);
    if (/^(19|20)\d{2}$/.test(n)) continue; // ano
    if (!base.has(n) && !base.has(n.replace(/,\d+$/, ""))) fora.add(m[0]);
  }
  return [...fora];
}

/** Nota da passada de correção quando a resposta trouxe números sem origem. */
export function notaNumerosSemOrigem(nums: string[]): string {
  const quais = nums.length
    ? `números que NÃO vieram de nenhuma consulta nem de nada que você recebeu (${nums.slice(0, 6).join(", ")})`
    : "dados (nomes, cargos, valores, contagens) sem NENHUMA consulta neste turno";
  return (
    `Sua resposta trouxe ${quais}. ` +
    "Isso é dado inventado. Consulte AGORA a ferramenta certa e responda só com os números que ela devolver, sem " +
    "mencionar esta correção. Se não houver ferramenta para isso, diga em uma frase que não consegue consultar."
  );
}
