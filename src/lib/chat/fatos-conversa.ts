/**
 * O QUE A CONVERSA JÁ ESTABELECEU — e que cada turno redescobria do zero.
 *
 * Hoje um turno enxerga o texto das mensagens e as tabelas persistidas, e nada
 * mais. Os FATOS resolvidos — de quem se fala, de que período, de qual centro de
 * custo, de qual evento — não atravessam: cada turno tenta deduzi-los de novo a
 * partir das últimas mensagens, e falha quando a conversa fica longa.
 *
 * ── O que isso custou, medido ───────────────────────────────────────────────
 * Conversa real de 20/08. No turno 19 ficaram estabelecidos o centro de custo
 * 10970104, o evento FGTS e as competências FEV/2025 e MAR/2025. No turno 23 o
 * usuário escreveu "por colaborador os valores do evento de FGTS para os dois
 * meses" — e o sistema, olhando só as três últimas mensagens, não achou período
 * nenhum e bloqueou CATORZE chamadas com "PERÍODO NÃO INFORMADO". A resposta
 * seguinte do usuário foi "Desisto".
 *
 * O agente não estava perdido. O sistema é que tinha perdido o fio.
 *
 * ── De onde os fatos vêm, e por que daí ─────────────────────────────────────
 * Dos PARÂMETROS das chamadas de ferramenta que DERAM CERTO. É a fonte mais
 * confiável que existe aqui e não custa nada: o sistema já resolveu aquele valor,
 * já o mandou para a API e a API respondeu. Não há inferência, não há segunda ida
 * ao modelo, não há o que alucinar.
 *
 * A alternativa — pedir a um LLM que extraia entidades da conversa — custaria uma
 * chamada por turno para produzir algo menos confiável do que o registro do que
 * de fato aconteceu.
 *
 * ── O que NÃO entra ─────────────────────────────────────────────────────────
 * Nome de pessoa, valor de salário, conteúdo de linha. Só CÓDIGOS e DATAS que já
 * transitaram na conversa: são o suficiente para reencontrar o dado e não
 * acumulam dado pessoal em repouso além do que a conversa já guarda.
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** Uma coisa que a conversa fixou. */
export type Fato = {
  /** Chave canônica: `periodo_ini`, `matricula`, `centro_custo`… */
  chave: string;
  valor: string;
  /** Ferramenta cuja chamada bem-sucedida estabeleceu o fato. */
  tool: string;
  /** ISO — o mais recente vence, e a idade aparece no prompt. */
  em: string;
};

/** Quantos fatos ficam vivos por conversa. Acima disso, os mais antigos saem. */
export const MAX_FATOS = 12;

/**
 * Nomes de parâmetro → chave canônica.
 *
 * As APIs do cliente chamam a mesma coisa de cinco jeitos (`matricula`,
 * `p_matricula`, `cod_matricula`…). Sem normalizar, o quadro de fatos vira uma
 * lista de sinônimos e o modelo tem de desempatar — que é justamente o trabalho
 * que este módulo existe para poupar.
 */
const CANONICO: { rx: RegExp; chave: string }[] = [
  { rx: /^(p_)?(cod_)?matricula(_alvo)?$/i, chave: "matricula" },
  { rx: /^(p_)?(cod_)?empresa$/i, chave: "empresa" },
  { rx: /^(p_)?(cod_)?filial$/i, chave: "filial" },
  { rx: /^(p_)?(cod_)?centro(_de)?_custo$/i, chave: "centro_custo" },
  { rx: /^(p_)?(cod_)?(ocorrencia|evento|rubrica)$/i, chave: "ocorrencia" },
  { rx: /^(p_)?(dt_|data_)?(ini|inicio|inicial)$|^(p_)?data_ini(cial)?$|^periodo_ini$/i, chave: "periodo_ini" },
  { rx: /^(p_)?(dt_|data_)?(fim|final)$|^(p_)?data_fim$|^periodo_fim$/i, chave: "periodo_fim" },
  { rx: /^(p_)?(competencia|mes_referencia|data)$/i, chave: "competencia" },
];

/** Rótulo humano para o bloco do prompt. */
const ROTULO: Record<string, string> = {
  matricula: "matrícula",
  empresa: "empresa",
  filial: "filial",
  centro_custo: "centro de custo",
  ocorrencia: "ocorrência/evento",
  periodo_ini: "período (início)",
  periodo_fim: "período (fim)",
  competencia: "competência",
};

function canonizar(nome: string): string | null {
  const n = String(nome ?? "").trim();
  for (const { rx, chave } of CANONICO) if (rx.test(n)) return chave;
  return null;
}

/** Valor utilizável: escalar curto e não vazio. Lista de um item conta. */
function valorUtil(v: unknown): string | null {
  const bruto = Array.isArray(v) ? (v.length === 1 ? v[0] : null) : v;
  if (bruto == null || typeof bruto === "object" || typeof bruto === "boolean") return null;
  const s = String(bruto).trim();
  if (!s || s.length > 40 || /^(null|undefined|todos|all)$/i.test(s)) return null;
  return s;
}

/**
 * Extrai fatos dos parâmetros de chamadas BEM-SUCEDIDAS.
 *
 * Chamada que falhou não estabelece nada: se a API recusou, o parâmetro pode ter
 * sido justamente o motivo.
 */
export function extrairFatos(
  chamadas: readonly { tool: string; params: unknown; ok: boolean }[],
  agora = new Date().toISOString(),
): Fato[] {
  const fora: Fato[] = [];
  for (const c of chamadas) {
    if (!c.ok || !c.params || typeof c.params !== "object") continue;
    for (const [nome, v] of Object.entries(c.params as Record<string, unknown>)) {
      const chave = canonizar(nome);
      const valor = chave ? valorUtil(v) : null;
      if (chave && valor) fora.push({ chave, valor, tool: c.tool, em: agora });
    }
  }
  return fora;
}

/**
 * Junta os fatos novos aos antigos: o mais RECENTE de cada chave vence.
 *
 * Sobrescrever em vez de acumular é a decisão que importa. Uma conversa que
 * falou de março e depois de abril fixou ABRIL; guardar os dois faria o modelo
 * escolher, que é o problema de origem.
 */
export function mesclarFatos(antigos: readonly Fato[], novos: readonly Fato[]): Fato[] {
  const porChave = new Map<string, Fato>();
  for (const f of [...antigos, ...novos]) {
    const atual = porChave.get(f.chave);
    if (!atual || f.em >= atual.em) porChave.set(f.chave, f);
  }
  return [...porChave.values()].sort((a, b) => b.em.localeCompare(a.em)).slice(0, MAX_FATOS);
}

/**
 * O bloco que vai ao prompt. Curto de propósito: entra em TODO turno da conversa,
 * e um quadro de fatos que custa mil tokens paga caro pelo que economiza.
 */
export function blocoDeFatos(fatos: readonly Fato[]): string {
  if (!fatos.length) return "";
  const linhas = fatos.map((f) => `- ${ROTULO[f.chave] ?? f.chave}: ${f.valor}`);
  return [
    "## JÁ ESTABELECIDO NESTA CONVERSA",
    "Estes valores foram usados em consultas que deram certo antes, nesta mesma conversa.",
    "REAPROVEITE-OS quando a mensagem atual não disser outro: é o que a pessoa já informou,",
    "e pedir de novo é fazê-la repetir o que já disse.",
    ...linhas,
    "Se a mensagem atual indicar valor DIFERENTE, o dela vence — estes são o padrão, não uma trava.",
    "Empresa, filial ou pessoa citada PELO NOME na mensagem nunca herda o código daqui: resolva o nome pela ferramenta de estrutura.",
  ].join("\n");
}

/**
 * A MENSAGEM NOMEIA OUTRA EMPRESA, FILIAL, CIDADE OU PESSOA?
 *
 * QA de 16/12/2026 (stefanini-dev), turnos 3, 6 e 8: a conversa tinha fixado a
 * empresa 27; o operador perguntou "quem tá de férias na w3haus" e a consulta
 * saiu com empresa 27. Depois, "afastados na Cyber" saiu com 43 — o código da
 * W3haus, fixado no turno anterior. O bloco dizia "se a mensagem indicar valor
 * DIFERENTE, o dela vence", mas um NOME não é reconhecido como valor diferente
 * de um CÓDIGO: o modelo via "w3haus", via "empresa: 27" e não ligava um ao outro.
 *
 * Aqui o servidor decide antes: se a mensagem aponta uma entidade pelo nome, os
 * códigos de estrutura herdados (empresa, filial, centro de custo, matrícula)
 * SAEM do bloco neste turno. O agente então resolve o nome — com
 * `estrutura_empresas`/`estrutura_filiais` — em vez de reaproveitar o código de
 * outra entidade. Períodos e competências continuam valendo: "e na w3haus?" não
 * muda o mês.
 *
 * Errar para o lado de suspender custa uma busca por nome; errar para o outro
 * lado entrega dado da empresa errada. Por isso a regra é larga.
 */
const CHAVES_ESTRUTURA = new Set(["empresa", "filial", "centro_custo", "matricula"]);

/** Palavras que vêm depois de "na/da/do…" e NÃO são nome de entidade. */
const GENERICOS = new Set(
  ("empresa empresas filial filiais unidade unidades cidade sede loja equipe time grupo area setor departamento " +
    "minha meu sua seu nossa nosso mesma mesmo mesmas mesmos outra outro essa esse esta este aquela aquele " +
    "hoje ontem amanha semana mes ano dia periodo competencia data inicio fim final total geral verdade frente " +
    "janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro " +
    "folha lista base sistema tela pagina relatorio consulta pergunta resposta cadastro planilha tabela " +
    "ferias situacao matricula cargo cargos centro custo salario beneficio beneficios ponto escala afastamento " +
    "ativos ativas afastados desligados colaborador colaboradores pessoa pessoas funcionario funcionarios " +
    "primeira primeiro segunda segundo ultima ultimo cada todas todos qual quais quanto quantos forma vez").split(" "),
);

const RX_ENTIDADE = /\b(?:na|da|do|no|pela|pelo|em|para a|para o)\s+((?:empresa|filial|unidade|cidade|loja|sede)\s+)?([A-Za-zÀ-ÿ][\wÀ-ÿ&.-]{2,})/g;

/**
 * Termo que nomeia uma entidade na mensagem, ou `null`.
 *
 * Revisão de 16/12: aceitar qualquer palavra depois de "na/do/em" suspendia os
 * fatos em "pedidos em aberto", "banco de horas", "pela manhã". Agora só conta
 * o que TEM CARA DE NOME:
 *  - marcador explícito ("empresa Cyber", "filial Centro") com termo não numérico;
 *  - termo com dígito e letra misturados ("w3haus");
 *  - termo Capitalizado no meio da frase ("na Cyber", "em Campina Grande");
 *  - nome de pessoa (duas palavras capitalizadas).
 * "na cyber" em minúsculas escapa — e cai na trava de procedência, que pede a
 * busca pelo nome. Suspender à toa custava mais: o agente perdia a empresa fixada.
 */
export function entidadeNomeada(mensagem: string): string | null {
  const msg = String(mensagem ?? "");
  const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  for (const x of msg.matchAll(RX_ENTIDADE)) {
    const marcador = !!x[1];
    const bruto = x[2] ?? "";
    const termo = semAcento(bruto);
    if (GENERICOS.has(termo)) continue;
    const temDigito = /\d/.test(termo) && /[a-z]/.test(termo);
    const capitalizado = /^[A-ZÀ-Þ]/.test(bruto) && (x.index ?? 0) > 0;
    if (capitalizado) {
      // O nome inteiro, não só a 1ª palavra: "Stefanini Cyber", não "stefanini" — que
      // casa cinco empresas do grupo (QA 16/12, resolução automática da empresa).
      const resto = msg.slice((x.index ?? 0) + x[0].length);
      const mais = resto.match(/^(?:\s+(?:(?:e|de|da|do|dos|das|&)\s+)?[A-ZÀ-Þ][\wÀ-ÿ&.-]*)*/)?.[0] ?? "";
      return semAcento(bruto + mais).replace(/\s+/g, " ").trim();
    }
    if (marcador || temDigito) return termo;
  }
  const pessoa = msg.match(/\b[A-ZÀ-Þ][\wÀ-ÿ]+\s+(?:d[aeo]s?\s+)?[A-ZÀ-Þ][\wÀ-ÿ]+/);
  if (pessoa && !/^(Qual|Quais|Quantos|Quantas|Quem|Como|Onde|Me|Mostre|Liste)\b/.test(pessoa[0])) return pessoa[0];
  return null;
}

/** Os fatos que valem para ESTA mensagem, e os que saíram (com o motivo). */
export function fatosParaMensagem(
  fatos: readonly Fato[],
  mensagem: string,
): { fatos: Fato[]; suspensos: string[]; termo: string | null } {
  const termo = entidadeNomeada(mensagem);
  if (!termo) return { fatos: [...fatos], suspensos: [], termo: null };
  const suspensos = fatos.filter((f) => CHAVES_ESTRUTURA.has(f.chave)).map((f) => f.chave);
  return { fatos: fatos.filter((f) => !CHAVES_ESTRUTURA.has(f.chave)), suspensos, termo };
}

/** A conversa já fixou um período? Alimenta o portão de período. */
export function temPeriodoFixado(fatos: readonly Fato[]): boolean {
  return fatos.some((f) => f.chave === "periodo_ini" || f.chave === "competencia");
}

type DbClient = SupabaseClient<Database>;

/** Lê o quadro de fatos da conversa. Nunca lança: sem fatos, o turno segue como sempre seguiu. */
export async function carregarFatos(db: DbClient, convId: string | null | undefined): Promise<Fato[]> {
  if (!convId) return [];
  try {
    const { data } = await db.from("conversations").select("fatos").eq("id", convId).maybeSingle();
    const bruto = (data as { fatos?: unknown } | null)?.fatos;
    if (!Array.isArray(bruto)) return [];
    return bruto.filter(
      (f): f is Fato =>
        !!f && typeof f === "object" &&
        typeof (f as Fato).chave === "string" && typeof (f as Fato).valor === "string",
    );
  } catch {
    return [];
  }
}

/**
 * Grava o quadro mesclado. Dispara sem esperar: o quadro serve ao turno SEGUINTE,
 * e segurar a resposta do usuário por causa dele seria trocar o barato pelo caro.
 */
export function salvarFatos(db: DbClient, convId: string | null | undefined, fatos: readonly Fato[]): void {
  if (!convId || !fatos.length) return;
  void db.from("conversations").update({ fatos: fatos as never }).eq("id", convId)
    .then(({ error }) => { if (error) console.error("[fatos] falha ao gravar:", error.message); });
}
