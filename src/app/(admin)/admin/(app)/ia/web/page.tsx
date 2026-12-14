import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { PageShell } from "@/components/ui/page-shell";
import { AbasIa, recusaIa } from "../_componentes/ia-shell";
import { WebAccessPanel, type WebAccessData } from "../web-access-panel";

export const metadata: Metadata = { title: "Acesso à web" };

/** ACESSO À WEB — se os assistentes podem ler sites citados na conversa. */
export default async function WebPage() {
  const recusa = await recusaIa("mudar o acesso à web da IA");
  if (recusa) return recusa;

  // A policy exige `ai.configure`; sem linha gravada, vale o padrão do código.
  const { data } = await (await createClient())
    .from("web_fetch_settings")
    .select("authoring_enabled, reader_enabled, allowlist")
    .eq("id", true)
    .maybeSingle();
  const web: WebAccessData = data
    ? { authoring: data.authoring_enabled, reader: data.reader_enabled, allowlist: data.allowlist ?? [] }
    : { authoring: true, reader: false, allowlist: [] };

  return (
    <PageShell
      abas={<AbasIa atual="web" />}
      titulo="Acesso à web"
      descricao="Se a IA pode abrir e ler um site quando alguém cita um endereço na conversa. Para os clientes, só os sites da lista."
    >
      <WebAccessPanel {...web} />
    </PageShell>
  );
}
