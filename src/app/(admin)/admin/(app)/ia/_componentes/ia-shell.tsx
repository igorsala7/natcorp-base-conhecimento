import type * as React from "react";
import { AbasRota } from "@/components/admin/abas-rota";
import { hasPermission, permissoesDo } from "@/lib/auth/permissions";
import { SemPermissao } from "@/components/ui/sem-permissao";

/**
 * A barra de abas da IA, lida do mapa de rotas e filtrada pelas permissões de
 * quem abre. Cada página monta o próprio `PageShell` (a anatomia fica visível
 * na página, que é o que `page-shell.test.ts` cobra) e passa esta barra em
 * `abas`.
 *
 * O título de cada aba é escrito como quem fala ("Gastos com IA", "Qual IA
 * faz cada tarefa"), não como rótulo de sistema: quem chega com pouca prática
 * de tela precisa saber em uma linha o que a página responde.
 */
export async function AbasIa({ atual }: { atual: string }) {
  return <AbasRota rota="/admin/ia" atual={atual} permissoes={await permissoesDo()} />;
}

/**
 * O portão da área. Devolve a tela de recusa pronta, ou `null` quando pode.
 * Um helper só para as nove abas não divergirem na mensagem nem na permissão.
 */
export async function recusaIa(
  oQue: string,
  permissao: "ai.configure" | "gestao.suporte" = "ai.configure",
): Promise<React.ReactNode | null> {
  if (await hasPermission(permissao, null)) return null;
  return (
    <SemPermissao
      titulo="Inteligência artificial"
      oQue={oQue}
      permissao={permissao}
      papel="Admin técnico"
    />
  );
}
