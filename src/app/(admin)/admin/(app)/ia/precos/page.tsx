import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { precosAusentes } from "@/lib/billing/pricing";
import { PageShell } from "@/components/ui/page-shell";
import { AbasIa, recusaIa } from "../_componentes/ia-shell";
import { getConsumo } from "../gastos/actions";
import { PrecosView, type LinhaPreco } from "./precos-view";

export const metadata: Metadata = { title: "Preços dos modelos" };

/** Primeiro dia do mês anterior, para a janela de "modelos em uso". */
function inicioDoMesPassado(agora = new Date()): string {
  return new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
}

/**
 * PREÇOS POR PROVEDOR E MODELO — o que cada empresa de IA cobra.
 *
 * O topo responde a pergunta que trouxe a pessoa aqui na maioria das vezes:
 * "por que o custo aparece incompleto?". A resposta é sempre um modelo usado
 * sem preço conferido, e a tela já oferece cadastrá-lo com a empresa e o nome
 * preenchidos.
 */
export default async function PrecosPage() {
  const recusa = await recusaIa("ver e mudar os preços da IA");
  if (recusa) return recusa;

  const de = inicioDoMesPassado();
  const ate = new Date().toISOString().slice(0, 10);
  const [{ data: precos }, consumo] = await Promise.all([
    (await createClient())
      .from("ai_model_prices")
      .select("id, provider, model, input_usd_mtok, output_usd_mtok, cache_read_mult, cache_write_mult, vigente_desde, confirmado, fonte")
      .order("provider")
      .order("model")
      .order("vigente_desde", { ascending: false })
      .range(0, 999),
    getConsumo({ de, ate }),
  ]);

  const usados = consumo.ok ? [...consumo.dados.cobravel, ...consumo.dados.naoCobravel] : [];

  return (
    <PageShell
      abas={<AbasIa atual="precos" />}
      titulo="Preços dos modelos"
      descricao="Quanto cada empresa de IA cobra por modelo. É com estes preços que o sistema calcula o custo de cada uso."
    >
      <PrecosView
        precos={(precos ?? []).map(
          (p): LinhaPreco => ({
            id: p.id,
            provider: p.provider,
            model: p.model,
            entrada: p.input_usd_mtok == null ? null : Number(p.input_usd_mtok),
            saida: p.output_usd_mtok == null ? null : Number(p.output_usd_mtok),
            cacheLeitura: Number(p.cache_read_mult),
            cacheEscrita: Number(p.cache_write_mult),
            vigenteDesde: String(p.vigente_desde).slice(0, 10),
            confirmado: p.confirmado,
            fonte: p.fonte,
          }),
        )}
        semPreco={precosAusentes(usados)}
        janelaDesde={de}
      />
    </PageShell>
  );
}
