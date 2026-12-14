import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";
import { Building2 } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { PlanoForm, type PlanoLinha } from "../../gestao/plano-form";
import { PageShell } from "@/components/ui/page-shell";
import { AbasIa, recusaIa } from "../_componentes/ia-shell";
import { SeletorCliente } from "./seletor-cliente";

export const metadata: Metadata = { title: "Planos e créditos" };

/**
 * PLANOS E CRÉDITOS — o contrato de cada cliente, um cliente por vez.
 *
 * É o MESMO formulário de Gestão de clientes › Configurar (o dono pediu as
 * duas portas, 16/10/2026), com as mesmas ações: as duas telas não têm como
 * divergir porque não há segunda cópia de nada. A página de créditos que o
 * cliente abre dentro do APEX não muda: ela lê o efeito destes termos, e este
 * formulário fica só no admin interno.
 *
 * Um cliente por vez, e a consulta já filtrada por ele: a tela nunca carrega o
 * plano de um cliente para mostrar o de outro.
 */
export default async function PlanosPage({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  const recusa = await recusaIa("mudar planos e créditos dos clientes", "gestao.suporte");
  if (recusa) return recusa;

  const db = createAdminClient();
  const [{ data: bases, error: erroBases }, sp] = await Promise.all([
    db.from("ai_bases").select("base_code, name, active").order("name"),
    searchParams,
  ]);
  if (erroBases) throw new Error(`Não foi possível ler a lista de clientes agora: ${erroBases.message}`);
  const clientes = (bases ?? [])
    .filter((b) => !!b.base_code)
    .map((b) => ({ code: b.base_code as string, nome: b.name?.trim() || (b.base_code as string), ativo: b.active }));

  const escolhido = clientes.find((c) => c.code === (sp.cliente ?? "").trim()) ?? null;

  let planos: PlanoLinha[] = [];
  if (escolhido) {
    const { data, error } = await db
      .from("ai_cliente_plano")
      .select("id, base_code, creditos_por_ciclo, usd_por_credito, tokens_por_credito, vigente_desde, observacao")
      .eq("base_code", escolhido.code)
      .order("vigente_desde", { ascending: false });
    // Sem isto, a falha abria o formulário com os valores padrão, como se o
    // cliente não tivesse contrato, e "Salvar" gravava por cima do real.
    if (error) throw new Error(`Não foi possível ler o plano de ${escolhido.nome} agora. Nada foi alterado.`);
    // VIGENTE = a mais recente que já começou. Um plano com data futura
    // aparece, mas ainda não vale. Mesma regra de Gestão de clientes.
    const hoje = new Date().toISOString().slice(0, 10);
    const lista = data ?? [];
    const vigente = lista.find((p) => p.vigente_desde <= hoje);
    planos = lista.map((p) => ({
      ...p,
      creditos_por_ciclo: Number(p.creditos_por_ciclo),
      usd_por_credito: Number(p.usd_por_credito),
      tokens_por_credito: Number(p.tokens_por_credito),
      vigente: p.id === vigente?.id,
    }));
  }

  return (
    <PageShell
      abas={<AbasIa atual="planos" />}
      titulo="Planos e créditos"
      descricao="Quantos créditos cada cliente compra por mês e quanto vale cada crédito. O cliente vê o saldo dele na própria tela de gestão; aqui só a Natcorp muda o contrato."
    >
      <div className="space-y-6">
        <SeletorCliente clientes={clientes} valor={escolhido?.code ?? ""} />
        {clientes.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Nenhum cliente cadastrado ainda"
            description="O plano é de cada cliente. Cadastre o cliente em Gestão de clientes e volte aqui."
          />
        ) : escolhido ? (
          <PlanoForm key={escolhido.code} baseCode={escolhido.code} baseNome={escolhido.nome} planos={planos} />
        ) : (
          <EmptyState
            icon={Building2}
            title="Escolha um cliente acima"
            description="O plano aparece só depois da escolha, para nunca mostrar o contrato de um cliente na tela de outro."
          />
        )}
      </div>
    </PageShell>
  );
}
