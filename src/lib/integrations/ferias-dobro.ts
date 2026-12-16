/**
 * FÉRIAS EM DOBRO — calculado no servidor, não pelo modelo.
 *
 * QA de 16/12/2026 (turno 4b): a NATI listou certo os 4 períodos vencidos de um
 * colaborador e não disse que 3 deles já tinham passado do período concessivo.
 * Para o RH esse é O dado da resposta: férias concedidas fora do concessivo são
 * pagas em DOBRO (CLT, art. 137).
 *
 * Regra: o concessivo termina 12 meses depois do FIM do período aquisitivo. Se
 * o período não foi totalmente gozado (situação ≠ GOZADO e saldo > 0):
 *   - hoje depois do fim do concessivo → "SIM — concessivo venceu em dd/mm/aaaa";
 *   - vence em até 60 dias → "ATENÇÃO — concessivo vence em dd/mm/aaaa";
 *   - senão → "NÃO".
 *
 * A coluna nova `EM_DOBRO` entra na própria linha: vai junto para a amostra, para
 * o dataset e para qualquer tabela ou arquivo que o agente montar.
 *
 * Só age quando a linha tem as colunas de férias — qualquer outra ferramenta
 * passa intacta. Puro e sem IO.
 */

const RX_FIM_AQUISITIVO = /^(data_fim_periodo_aquisitivo|dt_fim_per(iodo)?_(aquisitivo|ferias)|fim_periodo_aquisitivo)$/i;
const RX_SITUACAO = /^(situacao_ferias|ind_situacao_periodo|situacao_periodo)$/i;
const RX_LIMITE_INICIO = /^(data_limite_inicio_ferias|dt_lim_inic_ferias)$/i;
const RX_SALDO = /^(saldo_de_dias|saldo|saldo_dias)$/i;

function dataBR(v: unknown): Date | null {
  const m = String(v ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[3]!, +m[2]! - 1, +m[1]!));
  return Number.isNaN(d.getTime()) ? null : d;
}
const fmt = (d: Date) =>
  `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;

/** Hoje como DATA CIVIL de Brasília, à meia-noite UTC — o servidor roda em UTC. */
export function hojeBrasilia(agora = new Date()): Date {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(agora).split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

/** Último dia do concessivo: o mesmo dia do fim do aquisitivo, um ano depois (29/02 → 28/02). */
function fimConcessivo(fim: Date): Date {
  const c = new Date(Date.UTC(fim.getUTCFullYear() + 1, fim.getUTCMonth(), fim.getUTCDate()));
  return c.getUTCMonth() !== fim.getUTCMonth() ? new Date(Date.UTC(fim.getUTCFullYear() + 1, fim.getUTCMonth() + 1, 0)) : c;
}

function chave(o: Record<string, unknown>, rx: RegExp): string | undefined {
  return Object.keys(o).find((k) => rx.test(k));
}

/** Classifica uma linha. `null` quando a linha não é de férias. */
export function situacaoDobro(linha: Record<string, unknown>, hoje: Date): string | null {
  const kFim = chave(linha, RX_FIM_AQUISITIVO);
  const kSit = chave(linha, RX_SITUACAO);
  if (!kFim || !kSit) return null;
  const fim = dataBR(linha[kFim]);
  if (!fim) return null;
  const sit = String(linha[kSit] ?? "").trim().toUpperCase();
  const kSaldo = chave(linha, RX_SALDO);
  const saldo = kSaldo ? Number(String(linha[kSaldo] ?? "").replace(",", ".")) : NaN;
  // Só PENDENTE e PARCIAL têm dias a gozar. QA de repetição (16/12): o endpoint repassa
  // situações que não traduz ("C") e 8 de 13 períodos de um colaborador vinham assim —
  // contá-los dava "11 em dobro" contra 3 reais. Situação desconhecida não é pendência.
  if (!/^(PENDENTE|PARCIAL|P|R)$/.test(sit) || (Number.isFinite(saldo) && saldo <= 0)) return "NÃO";
  const concessivo = fimConcessivo(fim);
  // Dia contra dia: `hoje` chega já como data civil (ver `hojeBrasilia`).
  const dias = Math.round((concessivo.getTime() - hoje.getTime()) / 864e5);
  if (dias < 0) return `SIM — concessivo terminou em ${fmt(concessivo)}`;
  // O sistema traz o último dia para INICIAR férias de 30 dias dentro do concessivo.
  const kLim = chave(linha, RX_LIMITE_INICIO);
  const lim = kLim ? dataBR(linha[kLim]) : null;
  if (lim && hoje.getTime() > lim.getTime())
    return `ATENÇÃO — o prazo para iniciar terminou em ${fmt(lim)}; dias gozados depois de ${fmt(concessivo)} são pagos em dobro`;
  if (dias <= 60) return `ATENÇÃO — concessivo termina em ${fmt(concessivo)}`;
  return "NÃO";
}

/**
 * A letra crua vira o nome que o sistema usa (fontes do APEX: P pendente, G gozado,
 * C cancelado, Q quitado, R parcial). O endpoint só traduz P/G/R e repassa "C" e
 * "Q" — e "C" lido como pendência foi o "11 em dobro" do QA de repetição.
 */
const SITUACOES: Record<string, string> = { P: "PENDENTE", G: "GOZADO", C: "CANCELADO", Q: "QUITADO", R: "PARCIAL" };
function traduzirSituacao(l: Record<string, unknown>): Record<string, unknown> {
  const k = chave(l, RX_SITUACAO);
  const v = k ? String(l[k] ?? "").trim().toUpperCase() : "";
  return k && SITUACOES[v] ? { ...l, [k]: SITUACOES[v] } : l;
}

/** Anota `EM_DOBRO` nas linhas de férias e um resumo no envelope. Devolve o mesmo objeto quando não há o que anotar. */
export function anotarFeriasEmDobro<T>(dados: T, hoje = hojeBrasilia()): T {
  const anotar = (linhas: unknown[]) => {
    let sim = 0, atencao = 0, tocou = false;
    const out = linhas.map((l) => {
      if (!l || typeof l !== "object" || Array.isArray(l)) return l;
      const s = situacaoDobro(l as Record<string, unknown>, hoje);
      if (s == null) return l;
      tocou = true;
      if (s.startsWith("SIM")) sim++;
      else if (s.startsWith("ATENÇÃO")) atencao++;
      return { ...traduzirSituacao(l as Record<string, unknown>), EM_DOBRO: s };
    });
    return { out, sim, atencao, tocou };
  };
  const resumo = (sim: number, atencao: number) =>
    sim || atencao
      ? `FÉRIAS EM DOBRO (calculado pelo sistema, CLT art. 137): ${sim} período(s) já passaram do concessivo e, se ` +
        `concedidos agora, são pagos em dobro; ${atencao} vencem o concessivo em até 60 dias. DESTAQUE isto na resposta, ` +
        "com as datas da coluna EM_DOBRO."
      : null;
  if (Array.isArray(dados)) {
    const r = anotar(dados);
    return (r.tocou ? r.out : dados) as T;
  }
  if (dados && typeof dados === "object") {
    const o = dados as Record<string, unknown>;
    for (const k of ["items", "itens", "dados", "rows", "registros"]) {
      if (!Array.isArray(o[k])) continue;
      const r = anotar(o[k] as unknown[]);
      if (!r.tocou) return dados;
      const nota = resumo(r.sim, r.atencao);
      return { ...o, [k]: r.out, ...(nota ? { _alerta_ferias: nota } : {}) } as T;
    }
  }
  return dados;
}
