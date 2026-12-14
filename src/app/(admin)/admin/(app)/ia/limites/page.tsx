import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasEncryptionKey } from "@/lib/crypto/secrets";
import { PageShell } from "@/components/ui/page-shell";
import { AbasIa, recusaIa } from "../_componentes/ia-shell";
import { InfraPanel, type InfraData } from "../infra-panel";

export const metadata: Metadata = { title: "Limites e proteção" };

/**
 * LIMITES E PROTEÇÃO — o antigo bloco "Infra / Escala", que aparecia embaixo
 * de todas as abas de Sistema. Tabela deny-all: só service-role lê, e o
 * portão é a permissão checada acima. O token do Redis nunca sai daqui, só a
 * informação de que existe.
 */
export default async function LimitesPage() {
  const recusa = await recusaIa("mudar os limites da IA");
  if (recusa) return recusa;

  const { data: row } = await createAdminClient().from("infra_settings").select("*").eq("id", true).maybeSingle();
  const infra: InfraData = {
    redis_rest_url: row?.redis_rest_url ?? null,
    redis_token_present: Boolean(row?.redis_rest_token_enc),
    max_concurrency_per_base: row?.max_concurrency_per_base ?? null,
    daily_token_cap_per_base: row?.daily_token_cap_per_base ?? null,
    lease_ttl_seconds: row?.lease_ttl_seconds ?? null,
    cb_failures: row?.cb_failures ?? null,
    cb_window_ms: row?.cb_window_ms ?? null,
    cb_cooldown_ms: row?.cb_cooldown_ms ?? null,
  };

  return (
    <PageShell
      abas={<AbasIa atual="limites" />}
      titulo="Limites e proteção"
      descricao="O que segura o uso da IA quando algo sai do normal: um cliente usando demais, ou uma empresa de IA fora do ar."
    >
      <InfraPanel infra={infra} temChaveMestra={hasEncryptionKey()} />
    </PageShell>
  );
}
