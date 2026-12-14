"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast";

export type ResultadoAcao = { ok: boolean; msg?: string; error?: string };

/**
 * Roda uma Server Action e DIZ o resultado: verde com a mensagem do servidor,
 * vermelho com o motivo. Salvar em silêncio é o pior desfecho numa tela de
 * configuração: a pessoa não sabe se pegou e salva de novo, ou desiste achando
 * que salvou.
 */
export function useAcao() {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();

  function rodar(fn: () => Promise<ResultadoAcao>, depois?: (r: ResultadoAcao) => void) {
    iniciar(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.msg ?? "Salvo.");
      else toast.error(r.error ?? "Não foi possível salvar.");
      depois?.(r);
      router.refresh();
    });
  }

  return { pendente, rodar };
}
