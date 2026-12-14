import type { Metadata } from "next";
import { currentMaxLevel } from "@/lib/auth/roles";
import { hasEncryptionKey } from "@/lib/crypto/secrets";
import { PageShell } from "@/components/ui/page-shell";
import { AbasIa, recusaIa } from "../_componentes/ia-shell";
import { SeletorBase } from "../_componentes/seletor-base";
import { baseDaUrl, lerClientes, lerContas } from "../_componentes/dados";
import { contasComChave } from "../actions";
import { ContasView } from "./contas-view";

export const metadata: Metadata = { title: "Contas de IA" };

/**
 * AS CONTAS NOS PROVEDORES — quem a Natcorp paga e com que chave.
 *
 * "Conta" e não "provedor" no título: provedor é a empresa (Google, OpenAI);
 * o que se cadastra aqui é o ACESSO a ela, com chave e, se for o caso, com
 * dono (um cliente com conta própria). A palavra técnica fica ao lado.
 */
export default async function ContasPage({ searchParams }: { searchParams: Promise<{ base?: string }> }) {
  const recusa = await recusaIa("cadastrar contas de IA");
  if (recusa) return recusa;

  const [contas, clientes, comChave, nivel, sp] = await Promise.all([
    lerContas(),
    lerClientes(),
    contasComChave(),
    currentMaxLevel(null),
    searchParams,
  ]);
  const base = baseDaUrl(sp.base, clientes);

  return (
    <PageShell
      abas={<AbasIa atual="contas" />}
      titulo="Contas de IA"
      descricao="Cada conta é o acesso da Natcorp a uma empresa de IA, com a chave que ela forneceu. Sem conta com chave, a tarefa usa a configuração do servidor."
    >
      <div className="space-y-6">
        <SeletorBase
          bases={clientes}
          valor={base}
          explicaPadrao="Contas do padrão podem ser usadas para qualquer cliente."
          explicaCliente="Use quando o cliente tem conta própria no provedor e quer pagar direto a ele."
        />
        <ContasView
          key={base}
          base={base}
          contas={contas.filter((c) => c.base_code === base)}
          comChave={comChave}
          isOwner={nivel >= 100}
          temChaveMestra={hasEncryptionKey()}
        />
      </div>
    </PageShell>
  );
}
