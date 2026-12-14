import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * As leituras que mais de uma aba da IA faz. Cada aba busca só o que mostra;
 * o que se repete entre elas mora aqui, para as duas não lerem a mesma tabela
 * de dois jeitos.
 */

export type ContaIa = {
  id: string;
  name: string;
  kind: string;
  base_url: string | null;
  active: boolean;
  /** '' = conta do padrão, vale para todos os clientes. */
  base_code: string;
};

export type TarefaIa = {
  purpose: string;
  provider_id: string;
  model: string;
  base_code: string;
  /** Contingência: o que roda enquanto o cliente está sem crédito. */
  model_sem_credito: string | null;
  provider_sem_credito: string | null;
  /** Reserva: refaz a chamada quando o PROVEDOR principal falha. */
  model_reserva: string | null;
  provider_reserva: string | null;
};

export type BaseCliente = { code: string; nome: string };

/**
 * Leitura que falha LANÇA, e o `error.tsx` do admin mostra "tente de novo".
 * Devolver lista vazia fazia a falha parecer "nenhuma conta cadastrada", e a
 * tela convidava a cadastrar de novo o que já existe.
 */
function falhou(oQue: string, error: { message: string } | null): void {
  if (error) throw new Error(`Não foi possível ler ${oQue} agora: ${error.message}`);
}

export async function lerContas(): Promise<ContaIa[]> {
  const { data, error } = await (await createClient())
    .from("ai_providers")
    .select("id, name, kind, base_url, active, base_code")
    .order("name");
  falhou("as contas de IA", error);
  return (data ?? []) as ContaIa[];
}

export async function lerTarefas(): Promise<TarefaIa[]> {
  const { data, error } = await (await createClient())
    .from("ai_assignments")
    .select("purpose, provider_id, model, base_code, model_sem_credito, provider_sem_credito, model_reserva, provider_reserva");
  falhou("as tarefas da IA", error);
  return (data ?? []) as TarefaIa[];
}

/** Clientes ativos, para o "Para quem vale". Nome legível quando existe. */
export async function lerClientes(): Promise<BaseCliente[]> {
  const { data, error } = await createAdminClient()
    .from("ai_bases")
    .select("base_code, name")
    .eq("active", true)
    .order("name");
  falhou("a lista de clientes", error);
  return (data ?? [])
    .filter((b) => !!b.base_code)
    .map((b) => ({ code: b.base_code, nome: b.name?.trim() || b.base_code }));
}

/**
 * `?base=` validado contra a lista real. Um valor que não é cliente ativo cai
 * no padrão, em vez de abrir uma tela "configurando" um cliente que não existe.
 */
export function baseDaUrl(bruto: string | undefined, clientes: BaseCliente[]): string {
  const v = (bruto ?? "").trim();
  return clientes.some((c) => c.code === v) ? v : "";
}
