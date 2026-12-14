import type { Metadata } from "next";
import { Aviso } from "@/components/ui/aviso";
import { createClient } from "@/lib/supabase/server";
import { PROMPT_CATEGORIES } from "@/lib/ai/prompt-registry";
import { resolveCategory } from "@/lib/ai/prompts";
import { PageShell } from "@/components/ui/page-shell";
import { AbasIa, recusaIa } from "../_componentes/ia-shell";
import { Termo } from "../_componentes/termo";
import { PromptsPanel, type PromptCatUI } from "../prompts-panel";

export const metadata: Metadata = { title: "Prompts da IA" };

/**
 * PROMPTS — os textos de instrução de cada tarefa. Era a aba Prompts de
 * Sistema; o conteúdo e o comportamento são os mesmos. O aviso no topo existe
 * porque mudar um prompt é a forma mais fácil de piorar o assistente sem
 * perceber: a regra do projeto é medir antes e depois.
 */
export default async function PromptsPage() {
  const recusa = await recusaIa("mudar os prompts da IA");
  if (recusa) return recusa;

  const supabase = await createClient();
  const { data: rows } = await supabase.from("prompt_overrides").select("key");
  const comOverride = new Set((rows ?? []).map((r) => r.key));
  const categorias: PromptCatUI[] = await Promise.all(
    PROMPT_CATEGORIES.map(async (cat) => ({
      key: cat.key,
      label: cat.label,
      description: cat.description,
      hasOverride: comOverride.has(cat.key),
      fields: cat.fields.map((f) => ({
        key: f.key,
        label: f.label,
        type: f.type ?? ("text" as const),
        rows: f.rows ?? 4,
        hint: f.hint,
        min: f.min,
        max: f.max,
        step: f.step,
        def: String(f.default),
      })),
      values: await resolveCategory(cat.key),
    })),
  );

  return (
    <PageShell
      abas={<AbasIa atual="prompts" />}
      titulo="Prompts da IA"
      descricao={
        <>
          Os textos de instrução que dizem à IA como trabalhar em cada tarefa <Termo termo="prompt" />.
        </>
      }
    >
      <Aviso className="mb-6 max-w-[78ch]" titulo="Mudar um prompt muda as respostas para todos os clientes.">
        Altere com cuidado e teste depois. Se algo piorar, o botão de restaurar volta ao texto original.
      </Aviso>
      <PromptsPanel categorias={categorias} />
    </PageShell>
  );
}
