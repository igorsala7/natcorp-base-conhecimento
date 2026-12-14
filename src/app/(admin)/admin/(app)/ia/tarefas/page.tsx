import type { Metadata } from "next";
import { PageShell } from "@/components/ui/page-shell";
import { AbasIa, recusaIa } from "../_componentes/ia-shell";
import { SeletorBase } from "../_componentes/seletor-base";
import { baseDaUrl, lerClientes, lerContas, lerTarefas } from "../_componentes/dados";
import { TarefasView } from "./tarefas-view";

export const metadata: Metadata = { title: "Tarefas da IA" };

/**
 * QUAL IA FAZ CADA TAREFA.
 *
 * Era o bloco "Qual IA faz o quê" de Sistema › Inteligência artificial,
 * espremido entre a lista de provedores e o relatório de consumo. Ganhou
 * página própria porque é a configuração que mais muda o comportamento do
 * assistente: trocar o modelo do chat muda a resposta que o cliente recebe.
 */
export default async function TarefasPage({ searchParams }: { searchParams: Promise<{ base?: string }> }) {
  const recusa = await recusaIa("configurar a inteligência artificial");
  if (recusa) return recusa;

  const [contas, tarefas, clientes, sp] = await Promise.all([lerContas(), lerTarefas(), lerClientes(), searchParams]);
  const base = baseDaUrl(sp.base, clientes);

  // Um cliente usa a conta PRÓPRIA dele ou uma do padrão; o padrão só as suas.
  const contasUsaveis = base ? contas.filter((c) => c.base_code === base || c.base_code === "") : contas.filter((c) => c.base_code === "");

  return (
    <PageShell
      abas={<AbasIa atual="tarefas" />}
      titulo="Qual IA faz cada tarefa"
      descricao="Escolha a conta e o modelo de IA de cada trabalho: responder no chat, ler documentos, ajudar no editor. Pode deixar um modelo de reserva para quando algo falhar."
    >
      <div className="space-y-6">
        <SeletorBase
          bases={clientes}
          valor={base}
          explicaPadrao="O que você salvar aqui vale para todos os clientes que não têm configuração própria."
          explicaCliente="Tarefa sem escolha própria continua usando o padrão de todos os clientes."
        />
        <TarefasView
          key={base}
          base={base}
          contas={contasUsaveis.map((c) => ({ id: c.id, name: c.name, kind: c.kind, active: c.active }))}
          tarefas={tarefas.filter((t) => t.base_code === base)}
          padrao={base ? tarefas.filter((t) => t.base_code === "") : []}
          nomesContas={Object.fromEntries(contas.map((c) => [c.id, c.name]))}
        />
      </div>
    </PageShell>
  );
}
