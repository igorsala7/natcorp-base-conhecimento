/**
 * Remove campos de REMUNERAÇÃO de um resultado de ferramenta.
 *
 * Existe por uma regra do produto (Igor, 12/08/2026): o candidato pode ver a
 * requisição do processo seletivo dele, mas não os valores — "não mostrar dados
 * de salários, remuneração e total de remuneração".
 *
 * ── Por que por PADRÃO de nome, e não por lista fechada ─────────────────────
 * A lista fechada envelhece do lado errado: o dia em que a ORDS acrescentar
 * `salario_proposto` a um endpoint, o campo passa direto e ninguém percebe —
 * porque nada falha, só vaza. O padrão erra para o lado de esconder demais, que
 * é recuperável (alguém reclama que falta um campo) contra irrecuperável
 * (alguém viu o salário de outra pessoa).
 *
 * Os nomes vêm do retorno real de `candidatos_selecionados`: total_remuneracao,
 * salario, remuneracao_variavel, perc_beneficio_variavel, salario_pretendido,
 * salario_ultima/penultima/antepen, tipo_salario.
 */

const PROIBIDO = /salari|remunera|vencimento|provento|beneficio_variavel/i;

/** O nome do campo é de remuneração? */
export function campoDeRemuneracao(nome: string): boolean {
  return PROIBIDO.test(String(nome ?? ""));
}

/**
 * Devolve a MESMA estrutura sem os campos de remuneração, em qualquer
 * profundidade — o payload da ORDS varia entre `{items:[…]}`, lista crua e
 * objeto único, e esconder só no formato de hoje seria esconder por sorte.
 */
export function semRemuneracao<T>(data: T): T {
  if (Array.isArray(data)) return data.map((d) => semRemuneracao(d)) as unknown as T;
  if (!data || typeof data !== "object") return data;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (campoDeRemuneracao(k)) continue;
    out[k] = v && typeof v === "object" ? semRemuneracao(v) : v;
  }
  return out as unknown as T;
}

/**
 * USUÁRIO SEM PERMISSÃO DE SALÁRIO (17/12/2026, Igor: "o usuário abbezerra1 não pode
 * visualizar salário"). A regra do sistema é `F_ACESSO_SALARIO_APEX`, que o APEX aplica na
 * COLUNA do relatório — várias APIs devolvem o dado cru (medido: inf_pessoais_funcionais
 * mascarava o salário-base mas mandava remuneração variável e total). Aqui é a cerca única,
 * na porta do widget, para TODAS as ferramentas de todas as bases.
 *
 * Além do padrão de remuneração do candidato:
 *  - FGTS (saldo, depósito);
 *  - ferramenta de FOLHA (histórico financeiro, eventos financeiros, recibo): `valor*`/`vl_*`;
 *  - linha cujo TEXTO fala de salário/remuneração (ex.: "ALTERAÇÃO SALARIAL" na linha do
 *    tempo): saem os campos de valor daquela linha, o resto (data, motivo) fica.
 */
const FGTS = /fgts/i;
const VALOR = /^(valor|vl)(_|$)|_valor$|^valor_fato$/i;
const TOOL_DE_FOLHA = /financeir|folha|recibo|holerite|contracheque|pagamento/i;
const TEXTO_SALARIAL = /sal[aá]ri|remunera/i;

export function semSalario<T>(data: T, toolKey = ""): T {
  const folha = TOOL_DE_FOLHA.test(toolKey);
  const limpa = (d: unknown): unknown => {
    if (Array.isArray(d)) return d.map(limpa);
    if (!d || typeof d !== "object") return d;
    const linha = d as Record<string, unknown>;
    const falaDeSalario = Object.values(linha).some((v) => typeof v === "string" && TEXTO_SALARIAL.test(v));
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(linha)) {
      if (campoDeRemuneracao(k) || FGTS.test(k)) continue;
      if ((folha || falaDeSalario) && VALOR.test(k)) continue;
      out[k] = v && typeof v === "object" ? limpa(v) : v;
    }
    return out;
  };
  return limpa(data) as T;
}
