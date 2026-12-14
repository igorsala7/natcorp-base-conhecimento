import { z } from "zod";
import { CREDENTIAL_FIELDS, metaKeys, requiredKeys, type AuthType } from "@/lib/integrations/credentials";

/**
 * Regras PURAS das bases de integração e das credenciais (sem banco, sem env).
 * Usadas pelo núcleo `base-core.ts`, que serve ao admin e à API de gestão.
 * Ver docs/api-gestao-natcorp-sistema.md.
 */

// ─────────────────────────────── Bases ──────────────────────────────────────
export const baseSchema = z.object({
  base_code: z.string().trim().min(1, "Informe o código da base (p_base).").max(120),
  name: z.string().trim().min(1, "Informe o nome do cliente.").max(200),
  base_url: z.string().trim().nullish(),
  credential_id: z.string().uuid().nullish(),
  // Roteamento por assunto (Opção A): liga o recorte de tools por módulo nesta base.
  tool_routing: z.boolean().default(false),
  // API que lista os perfis do cliente (para a allowlist das ferramentas, #4).
  perfis_endpoint: z.string().trim().nullish(),
  perfis_campo: z.string().trim().nullish(),
  space_ids: z.array(z.string().uuid()).default([]),
  /** Painéis em que o widget aparece nesta base. `null` = todos (padrão). */
  widget_paineis: z.array(z.enum(["PO", "PG", "PC"])).nullish(),
});
export type BaseInput = z.infer<typeof baseSchema>;

export const baseUpdateSchema = baseSchema.extend({ id: z.string().uuid(), active: z.boolean() });
export type BaseUpdateInput = z.infer<typeof baseUpdateSchema>;

/**
 * A MENSAGEM DE CÓDIGO DUPLICADO, e por que são DUAS mensagens diferentes.
 *
 * `ai_bases` tem dois uniques sobre o código, e eles reprovam por motivos que a
 * pessoa vive de formas opostas:
 *
 *  · `ai_bases_base_code_key`: o código cru, igualzinho. "Já existe" é óbvio;
 *  · `ai_bases_base_code_normalizado_key` (20260925130000): o código
 *    `lower(btrim(...))`. Aqui a pessoa digitou algo que PARECE diferente do que
 *    está na lista ('Natcorp' contra 'natcorp', ou com um espaço no fim), e um
 *    "já existe uma base com esse código" a mandaria procurar um duplicado que
 *    ela não vai achar olhando. A mensagem precisa dizer o que não conta.
 *
 * Um 23505 de OUTRA restrição não é traduzido: sai a mensagem do banco, que é
 * ruim de ler mas verdadeira. Rotular tudo como código duplicado esconderia a
 * causa real.
 */
export function erroDeCodigoDuplicado(
  error: { code?: string | null; message?: string | null; details?: string | null } | null | undefined,
): string | null {
  if (error?.code !== "23505") return null;
  const onde = `${error.message ?? ""} ${error.details ?? ""}`;
  // O índice foi trocado depois: `ai_bases_codigo_normalizado_key` (função
  // codigo_normalizado, os cinco brancos) substituiu `ai_bases_base_code_normalizado_key`.
  // Aceitar os dois nomes: só o antigo deixava a mensagem crua do Postgres sair.
  if (onde.includes("ai_bases_codigo_normalizado_key") || onde.includes("ai_bases_base_code_normalizado_key")) {
    return (
      "Já existe um cliente com este código (as diferenças de maiúscula e de espaço não contam): " +
      "confira a lista antes de cadastrar."
    );
  }
  if (onde.includes("base_code")) return "Já existe uma base com esse código.";
  return null;
}

// ──────────────────────────── Credenciais ───────────────────────────────────
export const credSchema = z.object({
  id: z.string().uuid().optional(),
  baseId: z.string().uuid(),
  name: z.string().trim().min(1, "Dê um nome à credencial.").max(120),
  auth_type: z.enum(["none", "basic", "api_key", "bearer", "oauth2", "oauth2_user", "oracle"]),
  active: z.boolean().default(true),
  /** Blob de segredo por tipo; ausente/vazio no update = manter o atual. */
  secret: z.record(z.string(), z.string()).nullish(),
});
export type CredInput = z.infer<typeof credSchema>;

/**
 * Traduz o erro do Postgres para o que a pessoa precisa DECIDIR: nome repetido
 * é renomear; global repetida é escolher QUAL app do provedor vale para o
 * sistema. "duplicate key value violates unique constraint" não ajuda em nenhuma.
 */
export function erroDeGravacaoCredencial(error: { code?: string; message: string }, isGlobal: boolean): string {
  if (error.code !== "23505") return `Falha ao salvar: ${error.message}`;
  if (isGlobal || /global/.test(error.message)) {
    return (
      "Já existe outra credencial marcada como 'usar em todas as bases' para este provedor. " +
      "Desmarque a outra primeiro: só uma pode valer para o sistema inteiro, porque a URL de callback é única."
    );
  }
  return "Já existe uma credencial com esse nome nesta base.";
}

/**
 * Normaliza o blob vindo da tela/API: remove vazios e tira os campos `meta`
 * (provider, is_global...), que vão para COLUNA e não para o blob cifrado.
 * Saem antes de qualquer validação: sem isso eram cobrados como "faltando".
 */
export function prepararSegredo(
  bruto: Record<string, string> | null | undefined,
  authType: AuthType,
): { secret: Record<string, string>; provider: string | null; isGlobal: boolean } {
  const secret: Record<string, string> = {};
  for (const [k, v] of Object.entries(bruto ?? {})) if (v && v.trim()) secret[k] = v.trim();
  const provider = secret.provider?.trim().toLowerCase() || null;
  // "Vale para todas as bases": a URL de callback do sistema é única
  // (migration 20260812000000).
  const isGlobal = String(secret.is_global ?? "").trim() === "1";
  for (const k of metaKeys(authType)) delete secret[k];
  return { secret, provider, isGlobal };
}

/**
 * Mescla com o segredo já gravado: campo em branco = MANTER o gravado, campo
 * preenchido substitui. Sem isso, mudar um scope exigiria redigitar o Client
 * Secret. Quem chama só mescla quando o tipo de auth não mudou.
 */
export function mesclarSegredo(novo: Record<string, string>, antigoJson: string | null): Record<string, string> {
  const out = { ...novo };
  if (!antigoJson) return out;
  try {
    const antigo = JSON.parse(antigoJson) as Record<string, unknown>;
    for (const [k, v] of Object.entries(antigo)) {
      if (out[k] === undefined && (typeof v === "string" || typeof v === "number")) out[k] = String(v);
    }
  } catch {
    // Blob corrompido: segue com o que veio em vez de abortar; gravar por cima é
    // a única saída que a pessoa tem.
  }
  return out;
}

/**
 * Valida a credencial ANTES de criar qualquer linha. A ordem importa: gravar os
 * metadados primeiro deixava uma credencial criada e vazia quando a validação
 * recusava depois. Devolve a mensagem de erro ou null.
 */
export function validarCredencial(p: {
  authType: AuthType;
  provider: string | null;
  secret: Record<string, string>;
  nova: boolean;
  siteUrl: string | undefined;
}): string | null {
  const { authType, provider, secret, nova } = p;
  const informouSegredo = Object.keys(secret).length > 0;
  if (authType === "oauth2_user" && provider !== "microsoft" && provider !== "google") {
    return "Escolha o provedor: Microsoft ou Google.";
  }
  // Os campos avançados apontam para o PROVEDOR. Apontados para nós mesmos, o
  // servidor faz POST no próprio callback (que só aceita GET) e o consentimento
  // morre com um "HTTP 405" que não explica nada.
  if (authType === "oauth2_user") {
    let proprio = "";
    try {
      proprio = new URL(p.siteUrl ?? "").host.toLowerCase();
    } catch {
      proprio = "";
    }
    for (const campo of ["token_url", "authorize_url"] as const) {
      const v = secret[campo];
      if (!v) continue;
      let host = "";
      try {
        host = new URL(v).host.toLowerCase();
      } catch {
        return `A ${campo === "token_url" ? "URL do token" : "URL de consentimento"} não é uma URL válida. Deixe em branco para usar o padrão do provedor.`;
      }
      if ((proprio && host === proprio) || /\/connect\//.test(v)) {
        return "Esse campo é o endereço DO PROVEDOR, não o seu callback. O callback se cadastra no portal do Azure/Google. Deixe em branco para usar o padrão.";
      }
    }
  }
  if (authType !== "none" && informouSegredo) {
    const faltando = requiredKeys(authType).filter((k) => !secret[k]);
    if (faltando.length) {
      const rotulos = CREDENTIAL_FIELDS[authType]
        .filter((f) => faltando.includes(f.key))
        .map((f) => f.label)
        .join(", ");
      return `Preencha: ${rotulos}.`;
    }
  }
  // Credencial NOVA sem segredo nenhum também não passa: seria uma linha inerte
  // que só falha na primeira chamada, longe daqui.
  if (nova && authType !== "none" && !informouSegredo) return "Preencha as credenciais antes de salvar.";
  return null;
}
