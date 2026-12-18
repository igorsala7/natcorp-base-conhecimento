/**
 * QUAIS ATALHOS DE AÇÃO a pessoa vê na abertura do widget (18/12/2026). Puro, sem IO: quem consulta banco e
 * Oracle é `/api/v1/abertura`.
 *
 * Um atalho de ação só aparece quando as DUAS coisas valem:
 *   1. a ferramenta que faz o pedido está no ar para esta pessoa (habilitada na base e liberada para o
 *      painel/empresa/perfil dela — as mesmas cercas do chat);
 *   2. para as requisições, a pessoa tem o PROGRAMA da tela no sistema — a mesma regra do menu
 *      (`PKG_IA_TELA.acesso`, pelo endpoint `req_acesso`). O chamado interno não tem essa trava no Oracle.
 *
 * Desconhecido NÃO libera. Se o Oracle não respondeu, o atalho de requisição fica de fora: a pessoa continua
 * podendo escrever o pedido, e a própria ferramenta confere o acesso. Sugerir e a tela recusar é pior que não
 * sugerir.
 */
import type { ChavePergunta } from "./abertura";

/** Acesso às telas de requisição, como o endpoint `req_acesso` devolve. `null` = não foi possível apurar. */
export type AcessoTelas = { FERIAS: boolean; ABONO: boolean; ATESTADO: boolean };

/** Interpreta `{"FERIAS":"S","ABONO":"N","ATESTADO":"?"}`. Fora do formato vira `null`; "?" vira sem acesso. */
export function lerAcessoTelas(json: unknown): AcessoTelas | null {
  if (!json || typeof json !== "object") return null;
  const j = json as Record<string, unknown>;
  const telas = ["FERIAS", "ABONO", "ATESTADO"] as const;
  if (!telas.some((t) => typeof j[t] === "string")) return null;
  const sim = (v: unknown) => typeof v === "string" && v.trim().toUpperCase() === "S";
  return { FERIAS: sim(j.FERIAS), ABONO: sim(j.ABONO), ATESTADO: sim(j.ATESTADO) };
}

/** Qual ferramenta (e qual tela, quando há) cada atalho de ação exige. */
const EXIGE: Record<string, { tool: string; tela?: keyof AcessoTelas }> = {
  pedir_ferias: { tool: "requisicao_ferias_preparar", tela: "FERIAS" },
  pedir_ferias_equipe: { tool: "requisicao_ferias_preparar", tela: "FERIAS" },
  enviar_atestado: { tool: "requisicao_atestado_preparar", tela: "ATESTADO" },
  abonar_ponto: { tool: "requisicao_abono_preparar", tela: "ABONO" },
  abrir_chamado: { tool: "chamado_abrir" },
  meus_chamados: { tool: "chamado_meus" },
};

/** Ferramentas que a rota precisa saber se estão no ar — e se vale perguntar ao Oracle. */
export const FERRAMENTAS_DE_ACAO = [...new Set(Object.values(EXIGE).map((e) => e.tool))];
export const FERRAMENTAS_DE_REQUISICAO = [...new Set(Object.values(EXIGE).filter((e) => e.tela).map((e) => e.tool))];

/**
 * Os atalhos de ação liberados.
 *
 * @param ferramentas chaves das ferramentas de ação que passaram pelas cercas do chat para esta pessoa.
 * @param telas acesso às telas de requisição (`null` = não apurado → nenhuma requisição).
 */
export function acoesLiberadas(ferramentas: ReadonlySet<string>, telas: AcessoTelas | null): Set<ChavePergunta> {
  const out = new Set<ChavePergunta>();
  for (const [chave, req] of Object.entries(EXIGE)) {
    if (!ferramentas.has(req.tool)) continue;
    if (req.tela && !(telas && telas[req.tela])) continue;
    out.add(chave as ChavePergunta);
  }
  return out;
}
