import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "next/link";
import { ArrowRight, ChartNoAxesColumn } from "lucide-react";
import { hasEncryptionKey } from "@/lib/crypto/secrets";
import { mesCorrente } from "@/lib/billing/pricing";
import { PURPOSES, PURPOSE_GROUPS, RESERVA_APLICAVEL } from "@/lib/ai/catalog";
import { PageShell } from "@/components/ui/page-shell";
import { AbasIa, recusaIa } from "./_componentes/ia-shell";
import { lerContas, lerTarefas } from "./_componentes/dados";
import { lerGastos } from "./_componentes/gastos-dados";
import { contasComChave } from "./actions";
import { Extrato } from "./_componentes/extrato";
import { ParaOndeFoi } from "./_componentes/para-onde-foi";
import { recortesDeCusto } from "./_componentes/custos";
import { dolar, nomeDoMes } from "./_componentes/formato";
import { Saude, type ItemSaude } from "./_componentes/saude";

export const metadata: Metadata = { title: "Inteligência artificial" };

/** Tarefas que o cliente usa: as que, se pararem, alguém do lado de fora nota. */
const ATENDIMENTO = new Set(["chat", "chat_ferramentas", "report_analysis", "query_rewrite"]);

function mesPassado(agora = new Date()) {
  const y = agora.getUTCFullYear();
  const m = agora.getUTCMonth();
  return {
    de: new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10),
    ate: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
  };
}

/**
 * O RESUMO — a porta de entrada da área de IA.
 *
 * Responde, nesta ordem, as duas perguntas de quem abre: "quanto está
 * custando?" e "está tudo funcionando?". Cada problema da lista diz o que
 * acontece se ninguém fizer nada e leva direto à aba onde se resolve; um
 * aviso sem caminho só gera ansiedade.
 */
export default async function IaResumoPage() {
  const recusa = await recusaIa("ver a área de inteligência artificial");
  if (recusa) return recusa;

  const mes = mesCorrente();
  const passado = mesPassado();
  const [g, gPassado, contas, tarefas, comChave] = await Promise.all([
    lerGastos({ ...mes, cliente: "" }),
    lerGastos({ ...passado, cliente: "" }),
    lerContas(),
    lerTarefas(),
    contasComChave(),
  ]);

  const contaPorId = new Map(contas.map((c) => [c.id, c]));
  const padrao = tarefas.filter((t) => t.base_code === "");
  const nomeTarefa = (p: string) => PURPOSES.find((x) => x.key === p)?.label ?? p;

  // ── A lista de "está tudo funcionando?" ──────────────────────────────────
  const itens: ItemSaude[] = [];

  if (!hasEncryptionKey()) {
    itens.push({
      nivel: "erro",
      titulo: "As chaves das contas de IA estão guardadas sem proteção",
      texto: "Falta a variável APP_ENCRYPTION_KEY no servidor. Peça à equipe técnica para definir; depois, salve cada chave de novo.",
      href: "/admin/ia/contas",
      acao: "Ver contas",
    });
  }

  if (contas.length === 0) {
    itens.push({
      nivel: "erro",
      titulo: "Nenhuma conta de IA cadastrada",
      texto: "Todas as tarefas usam a configuração do servidor. Cadastre a conta de cada empresa de IA para escolher quem faz cada tarefa.",
      href: "/admin/ia/contas",
      acao: "Cadastrar conta",
    });
  }

  for (const t of padrao) {
    const conta = contaPorId.get(t.provider_id);
    if (!conta) {
      itens.push({
        nivel: "erro",
        titulo: `${nomeTarefa(t.purpose)} aponta para uma conta que foi apagada`,
        texto: "Escolha outra conta para esta tarefa. Até lá ela usa a configuração do servidor.",
        href: "/admin/ia/tarefas",
        acao: "Ajustar a tarefa",
      });
    } else if (!conta.active) {
      itens.push({
        nivel: "erro",
        titulo: `${nomeTarefa(t.purpose)} usa uma conta desligada`,
        texto: `A conta "${conta.name}" está desligada. Ligue a conta ou escolha outra para esta tarefa.`,
        href: "/admin/ia/tarefas",
        acao: "Ajustar a tarefa",
      });
    }
  }

  const semChave = contas.filter((c) => c.active && !comChave[c.id]);
  for (const c of semChave) {
    itens.push({
      nivel: "atencao",
      titulo: `A conta "${c.name}" está sem chave`,
      texto: "Sem chave ela não funciona. Tarefas que a usam caem na configuração do servidor.",
      href: "/admin/ia/contas",
      acao: "Colocar a chave",
    });
  }

  const semReserva = padrao.filter((t) => ATENDIMENTO.has(t.purpose) && RESERVA_APLICAVEL.has(t.purpose as never) && !t.provider_reserva);
  if (semReserva.length > 0) {
    itens.push({
      nivel: "atencao",
      titulo:
        semReserva.length === 1
          ? `${nomeTarefa(semReserva[0]!.purpose)} não tem modelo de reserva`
          : `${semReserva.length} tarefas do atendimento não têm modelo de reserva`,
      texto: `Se a empresa de IA ficar fora do ar ou sem crédito, ${semReserva.length === 1 ? "esta tarefa para" : "estas tarefas param"} de responder aos clientes${semReserva.length > 1 ? `: ${semReserva.map((t) => nomeTarefa(t.purpose)).join(", ")}` : ""}.`,
      href: "/admin/ia/tarefas",
      acao: "Definir reserva",
    });
  }

  const reservaNaMesma = padrao.filter((t) => t.provider_reserva && t.provider_reserva === t.provider_id);
  if (reservaNaMesma.length > 0) {
    itens.push({
      nivel: "atencao",
      titulo: "Reserva na mesma empresa da tarefa principal",
      texto: `${reservaNaMesma.map((t) => nomeTarefa(t.purpose)).join(", ")}: se essa empresa cair, a reserva cai junto. Prefira outra empresa.`,
      href: "/admin/ia/tarefas",
      acao: "Trocar a reserva",
    });
  }

  if (g.pago.faltam.length > 0) {
    itens.push({
      nivel: "atencao",
      titulo: g.pago.faltam.length === 1 ? "Um modelo usado este mês está sem preço" : `${g.pago.faltam.length} modelos usados este mês estão sem preço`,
      texto: `O custo de ${g.pago.faltam.map((f) => f.model).join(", ")} não entra nos totais até o preço ser conferido.`,
      href: "/admin/ia/precos",
      acao: "Cadastrar o preço",
    });
  }

  const ativasComChave = contas.filter((c) => c.active && comChave[c.id]).length;
  if (ativasComChave > 0) {
    itens.push({
      nivel: "ok",
      titulo: `${ativasComChave} conta${ativasComChave > 1 ? "s" : ""} de IA ativa${ativasComChave > 1 ? "s" : ""} com chave`,
      texto: "Prontas para uso nas tarefas.",
    });
  }
  const atendimentoConfigurado = padrao.filter((t) => ATENDIMENTO.has(t.purpose));
  if (atendimentoConfigurado.length > 0 && semReserva.length === 0) {
    itens.push({
      nivel: "ok",
      titulo: "O atendimento tem reserva",
      texto: "Se uma empresa de IA falhar, outra responde no lugar.",
    });
  }

  const passadoTexto =
    gPassado.todas.length === 0
      ? null
      : `No mês passado inteiro (${nomeDoMes(passado.de)}), a IA custou ${gPassado.pago.faltam.length > 0 ? "pelo menos " : ""}${dolar(gPassado.pago.usd)}.`;

  return (
    <PageShell
      abas={<AbasIa atual="resumo" />}
      titulo="Inteligência artificial"
      descricao="Quanto a IA está custando, se está tudo funcionando e qual IA faz cada tarefa. Para mudar algo, use as abas acima."
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {g.erro ? (
            <p role="alert" className="rounded-md border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
              Não foi possível ler os gastos agora: {g.erro}. Tente de novo em alguns minutos.
            </p>
          ) : g.todas.length === 0 ? (
            <EmptyState
              icon={ChartNoAxesColumn}
              title={`Nenhum uso de IA em ${nomeDoMes(mes.de)} até agora`}
              description="Assim que alguém usar o chat ou o sistema chamar a IA, o custo aparece aqui."
            />
          ) : (
            <Extrato
              titulo={`Quanto a IA custou em ${nomeDoMes(mes.de)} até hoje`}
              cotacao={g.cotacao}
              faltam={g.pago.faltam}
              linhas={[
                {
                  rotulo: "O que a Natcorp pagou às empresas de IA",
                  explica: "Tudo somado: chat dos clientes, portal público e uso interno.",
                  usd: g.pago.usd,
                  parcial: g.pago.faltam.length > 0,
                  destaque: true,
                },
                {
                  rotulo: "O que cobrar dos clientes",
                  explica: "Só o uso pelo widget entra na cobrança.",
                  usd: g.aCobrarUsd,
                },
              ]}
              rodape={
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {passadoTexto ? <span>{passadoTexto}</span> : null}
                  <Link href="/admin/ia/gastos" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                    Ver os gastos em detalhe <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </p>
              }
            />
          )}
          {g.todas.length > 0 ? (
            <ParaOndeFoi titulo="Onde foi o gasto este mês" recortes={recortesDeCusto(g.todas, g.nomeCliente).slice(0, 2)} />
          ) : null}
        </div>

        <div className="min-w-0 space-y-6">
          <Saude itens={itens} />

          <section aria-labelledby="quem-faz" className="rounded-xl border border-border bg-surface shadow-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2 fio-marca px-5 py-4">
              <h2 id="quem-faz" className="text-base font-extrabold tracking-[-0.02em] text-text">
                Qual IA faz cada tarefa
              </h2>
              <Link href="/admin/ia/tarefas" className="text-sm font-medium text-primary hover:underline">
                Mudar
              </Link>
            </div>
            <div className="divide-y divide-border">
              {PURPOSE_GROUPS.map((grupo) => {
                const doGrupo = PURPOSES.filter((p) => p.grupo === grupo.key);
                return (
                  <div key={grupo.key} className="px-5 py-3">
                    <h3 className="text-xs font-semibold text-text-muted">{grupo.label}</h3>
                    <ul className="mt-1.5 space-y-1.5">
                      {doGrupo.map((p) => {
                        const t = padrao.find((x) => x.purpose === p.key);
                        const conta = t ? contaPorId.get(t.provider_id) : undefined;
                        return (
                          <li key={p.key} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                            <span className="text-text">{p.label}</span>
                            {t ? (
                              <span className="min-w-0 text-right text-text-muted">
                                {conta?.name ?? "Conta removida"} · <span className="font-mono text-xs">{t.model}</span>
                              </span>
                            ) : (
                              <span className="text-text-muted">{p.key === "ocr" ? "Desligada" : "Configuração do servidor"}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </PageShell>
  );
}
