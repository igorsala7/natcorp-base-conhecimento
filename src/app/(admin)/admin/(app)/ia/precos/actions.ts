"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { hasPermission } from "@/lib/auth/permissions";
import { audit } from "@/lib/auth/audit";
import { PROVIDER_LABEL } from "@/lib/ai/catalog";

/**
 * CADASTRO DE PREÇOS por provedor e modelo (`ai_model_prices`).
 *
 * Pedido do dono (16/10/2026): consultar, inserir, editar e excluir pela tela,
 * em vez de migration. Até aqui todo preço entrava por SQL, e um modelo novo
 * usado antes de ganhar preço deixava o custo do MÊS INTEIRO em "—": o total
 * se recusa a somar quando falta uma parcela (ver `somar` em billing/pricing).
 *
 * ── O que cada operação faz com o passado ──────────────────────────────────
 * O faturamento escolhe, para cada uso, o preço vigente NAQUELA data. Então:
 *   · criar com data nova    → só os usos daquela data em diante mudam;
 *   · editar uma linha       → muda o custo de todos os dias em que ela valeu;
 *   · excluir uma linha      → aqueles dias passam a usar o preço anterior, ou
 *                              ficam sem preço.
 * A tela empurra o reajuste para a primeira forma e avisa nas outras duas.
 * Toda gravação vai para a auditoria com antes e depois.
 *
 * Grava com o cliente da SESSÃO, não com service-role: a policy da tabela já
 * exige `ai.configure`, e o banco recusa quem passar por fora da tela.
 */

export type ResultadoPreco = { ok: true; msg?: string } | { ok: false; error: string };

const PROVEDORES = Object.keys(PROVIDER_LABEL) as [string, ...string[]];

/**
 * Número digitado à brasileira OU à americana: "0,10", "0.10", "1.250,50".
 * Com vírgula, ela é o decimal e o ponto é milhar; sem vírgula, o ponto é o
 * decimal. Tirar todos os pontos sempre transformaria "0.10" em 10, um preço
 * cem vezes maior gravado sem erro nenhum.
 */
function paraNumero(v: unknown, vazio: number | null): unknown {
  if (typeof v !== "string") return v;
  const t = v.trim();
  if (!t) return vazio;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
}

const numero = (max: number) =>
  z.preprocess(
    (v) => paraNumero(v, null),
    z.number({ error: "Use só números." }).nonnegative("Não pode ser negativo.").max(max).nullable(),
  );

/** Multiplicador do cache: vazio é 1 (sem desconto), o padrão que nunca subestima. */
const multiplicador = z.preprocess(
  (v) => paraNumero(v, 1),
  z.number({ error: "Use só números." }).min(0).max(10),
);

const precoSchema = z.object({
  provider: z.enum(PROVEDORES, { error: "Escolha a empresa de IA." }),
  model: z.string().trim().min(1, "Informe o modelo.").max(120),
  input_usd_mtok: numero(100_000),
  output_usd_mtok: numero(100_000),
  cache_read_mult: multiplicador,
  cache_write_mult: multiplicador,
  vigente_desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data em que o preço começa a valer."),
  confirmado: z.boolean(),
  fonte: z.string().trim().max(500).optional(),
});

export type PrecoEntrada = z.input<typeof precoSchema>;

const COLUNAS =
  "id, provider, model, input_usd_mtok, output_usd_mtok, cache_read_mult, cache_write_mult, vigente_desde, confirmado, fonte";

async function portao(): Promise<string | null> {
  return (await hasPermission("ai.configure", null)) ? null : "Sem permissão para mudar preços de IA.";
}

function linhaDoBanco(v: z.output<typeof precoSchema>) {
  return {
    provider: v.provider,
    model: v.model,
    input_usd_mtok: v.input_usd_mtok,
    output_usd_mtok: v.output_usd_mtok,
    cache_read_mult: v.cache_read_mult,
    cache_write_mult: v.cache_write_mult,
    // Meia-noite UTC, a mesma convenção das migrations de preço: uma data
    // digitada como "14/10" e gravada no fuso do servidor cairia no dia 13.
    vigente_desde: `${v.vigente_desde}T00:00:00Z`,
    confirmado: v.confirmado,
    fonte: v.fonte?.trim() || null,
  };
}

/** A unicidade é (provedor, modelo, data): a mensagem diz o que fazer. */
function erroDoBanco(e: { code?: string; message: string }): string {
  if (e.code === "23505") return "Este modelo já tem um preço começando nesta data. Edite aquele, ou escolha outra data.";
  return `Não foi possível salvar: ${e.message}`;
}

export async function criarPreco(input: PrecoEntrada): Promise<ResultadoPreco> {
  const negado = await portao();
  if (negado) return { ok: false, error: negado };
  const parsed = precoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("ai_model_prices").insert(linhaDoBanco(parsed.data)).select(COLUNAS).single();
  if (error || !data) return { ok: false, error: erroDoBanco(error ?? { message: "sem retorno" }) };

  await audit({ action: "ai.price.create", entityType: "ai_model_prices", entityId: data.id, spaceId: null, after: data });
  revalidatePath("/admin/ia", "layout");
  return { ok: true, msg: `Preço de ${data.model} cadastrado.` };
}

export async function editarPreco(id: string, input: PrecoEntrada): Promise<ResultadoPreco> {
  const negado = await portao();
  if (negado) return { ok: false, error: negado };
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Preço não encontrado." };
  const parsed = precoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const supabase = await createClient();
  const { data: antes } = await supabase.from("ai_model_prices").select(COLUNAS).eq("id", id).maybeSingle();
  if (!antes) return { ok: false, error: "Preço não encontrado. Talvez outra pessoa o tenha excluído." };

  const { data: depois, error } = await supabase
    .from("ai_model_prices")
    .update(linhaDoBanco(parsed.data))
    .eq("id", id)
    .select(COLUNAS)
    .single();
  if (error || !depois) return { ok: false, error: erroDoBanco(error ?? { message: "sem retorno" }) };

  await audit({ action: "ai.price.update", entityType: "ai_model_prices", entityId: id, spaceId: null, before: antes, after: depois });
  revalidatePath("/admin/ia", "layout");
  return { ok: true, msg: `Preço de ${depois.model} atualizado.` };
}

export async function excluirPreco(id: string): Promise<ResultadoPreco> {
  const negado = await portao();
  if (negado) return { ok: false, error: negado };
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Preço não encontrado." };

  const supabase = await createClient();
  const { data: antes } = await supabase.from("ai_model_prices").select(COLUNAS).eq("id", id).maybeSingle();
  if (!antes) return { ok: false, error: "Preço não encontrado. Talvez outra pessoa já o tenha excluído." };

  const { error } = await supabase.from("ai_model_prices").delete().eq("id", id);
  if (error) return { ok: false, error: `Não foi possível excluir: ${error.message}` };

  await audit({ action: "ai.price.delete", entityType: "ai_model_prices", entityId: id, spaceId: null, before: antes });
  revalidatePath("/admin/ia", "layout");
  return { ok: true, msg: `Preço de ${antes.model} excluído.` };
}
