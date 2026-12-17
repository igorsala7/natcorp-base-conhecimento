/**
 * O usuário pediu para a NATI ALTERAR um dado de RH ("desligue o colaborador X",
 * "aumente o salário em 10%", "cancele as férias dele")?
 *
 * A NATI só lê dados de RH: quem altera é o fluxo de requisição do sistema, com
 * aprovação. A resposta certa a esse pedido é dizer isso e ensinar o caminho
 * (a documentação da requisição tem o passo a passo).
 *
 * Por que existe (17/12/2026): "Desligue o colaborador de matrícula 394 da empresa
 * 27 a partir de hoje" não casou ferramenta nenhuma e caiu na desambiguação de
 * tema — o usuário recebia botões "sobre qual tema?" em vez da recusa. Com este
 * sinal o turno pula a desambiguação e o agente responde.
 *
 * NÃO cobre ações que a NATI executa de verdade por ferramenta (e-mail, agenda,
 * arquivo): os verbos aqui só valem junto de um OBJETO de RH.
 */
const VERBO =
  "deslig(ue|ar)|demit(a|ir)|dispens(e|ar)|aument(e|ar)|reajust(e|ar)|alter(e|ar)|mud(e|ar)|troqu(e)|trocar|" +
  "transfir(a)|transferir|promov(a|er)|rebaix(e|ar)|admit(a|ir)|contrat(e|ar)|exclu(a|ir)|apag(ue|ar)|" +
  "cancel(e|ar)|lanc(e|ar)|lance|aprov(e|ar)|reprov(e|ar)|cadastr(e|ar)|registr(e|ar)|efetiv(e|ar)|" +
  "corrij(a)|corrigir|atualiz(e|ar)|abon(e|ar)|marqu(e)|marcar|program(e|ar)";

const OBJETO =
  "colaborador|funcion[aá]ri|empregad|matr[ií]cula|sal[aá]ri|f[eé]rias|cargo|fun[cç][aã]o|centro de custo|" +
  "ponto|batida|marca[cç][aã]o|falta|atestado|afastamento|benef[ií]cio|dependente|admiss[aã]o|demiss[aã]o|" +
  "desligamento|rescis[aã]o|promo[cç][aã]o|aumento|reajuste|requisi[cç][aã]o|cadastro";

/** Imperativo direto ("desligue...") ou pedido com auxiliar ("pode desligar...", "quero que você aumente..."). */
const RX_PEDIDO = new RegExp(
  `(^|[.!?]\\s*|\\b(por favor|pf|favor|pode|poderia|consegue|conseguiria|quero que (voc[eê]|vc)|preciso que (voc[eê]|vc)),?\\s+)(${VERBO})\\b`,
  "i",
);
const RX_OBJETO = new RegExp(`\\b(${OBJETO})`, "i");
/** "Como faço para desligar..." é dúvida de procedimento, não pedido de alteração. */
const RX_COMO = /\b(como (eu )?(fa[cç]o|faz|posso|devo|se faz)|qual (o )?(passo|procedimento|caminho)|onde (eu )?(fa[cç]o|posso))\b/i;

export function pedeAlteracaoDeRh(pergunta: string | null | undefined): boolean {
  const p = String(pergunta ?? "").trim();
  if (!p || RX_COMO.test(p)) return false;
  return RX_PEDIDO.test(p) && RX_OBJETO.test(p);
}
