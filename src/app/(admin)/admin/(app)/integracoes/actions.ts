"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePermission } from "@/lib/auth/permissions";
import { audit } from "@/lib/auth/audit";
import { tryDecryptSecret } from "@/lib/crypto/secrets";
import { chavesSecretas, separarCampos, type AuthType } from "@/lib/integrations/credentials";
import { syncBaseModules } from "@/lib/integrations/module-sync";
import { baseSchema, baseUpdateSchema, credSchema } from "@/lib/integrations/base-rules";
import {
  createBaseCore,
  updateBaseCore,
  deleteBaseCore,
  saveCredentialCore,
  deleteCredentialCore,
} from "@/lib/integrations/base-core";
import { passosDeConfiguracao, resumo, temFalha, type Passo, type ToolDiag } from "@/lib/integrations/base-health";
import { getOAuthToken, invalidateOAuthToken } from "@/lib/integrations/oauth";
import {
  garantirChaveDaBase,
  ehFalha,
  montarBlocoApex,
  widgetKeyDoEspaco,
  siteDaGestao,
} from "@/lib/tracking/chave-base";
import type { Json } from "@/lib/database.types";

export type IntegResult = { ok: true; id?: string } | { ok: false; error: string };

async function garantirPermissao(): Promise<string | null> {
  try {
    await requirePermission("integrations.manage", null);
    return null;
  } catch {
    return "Sem permissão para gerenciar integrações.";
  }
}

/**
 * Sincroniza a taxonomia de módulos/submódulos da base a partir do endpoint do
 * cliente (Fase 2b) → alimenta o seletor de módulo/submódulo das tools. Reusa a
 * credencial da base (OAuth ORDS).
 */
export async function syncModulesAction(baseCode: string): Promise<IntegResult & { count?: number }> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const r = await syncBaseModules(String(baseCode ?? "").trim());
  if (!r.ok) return { ok: false, error: r.error ?? "Falha ao sincronizar módulos." };
  await audit({ action: "integrations.modules.sync", entityType: "ai_base", entityId: baseCode, spaceId: null, after: { count: r.count } });
  revalidatePath("/admin/integracoes");
  return { ok: true, count: r.count };
}

// ─────────────────────────────── Bases ──────────────────────────────────────
// Regra (validação + gravação) em @/lib/integrations/base-core, a mesma da API
// de gestão. Aqui fica só o portão: sessão, RBAC, auditoria e revalidate.
export async function createBase(input: unknown): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = baseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const r = await createBaseCore(supabase, parsed.data, user?.id ?? null);
  if (!r.ok) return { ok: false, error: r.error };
  await audit({ action: "integrations.base.create", entityType: "ai_base", entityId: r.id, spaceId: null, after: parsed.data });
  revalidatePath("/admin/integracoes");
  return { ok: true, id: r.id };
}

export async function updateBase(input: unknown): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = baseUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const supabase = await createClient();
  const r = await updateBaseCore(supabase, parsed.data);
  if (!r.ok) return { ok: false, error: r.error };
  const { id, base_code, name, active } = parsed.data;
  await audit({ action: "integrations.base.update", entityType: "ai_base", entityId: id, spaceId: null, after: { base_code, name, active } });
  revalidatePath("/admin/integracoes");
  return { ok: true, id };
}

/** Salva o layout do mapa visual (posições dos nós) de uma base. Cosmético — sem auditoria. */
const layoutSchema = z.object({
  baseId: z.string().uuid(),
  layout: z.record(z.string(), z.object({ x: z.number(), y: z.number() })),
});

export async function saveFlowLayout(input: unknown): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = layoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Layout inválido." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("ai_bases")
    .update({ flow_layout: parsed.data.layout as unknown as Json })
    .eq("id", parsed.data.baseId);
  if (error) return { ok: false, error: `Falha ao salvar o layout: ${error.message}` };
  // Cosmético: não revalida (evita refetch a cada arraste).
  return { ok: true };
}

export async function deleteBase(id: string): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const supabase = await createClient();
  const r = await deleteBaseCore(supabase, id);
  if (!r.ok) return { ok: false, error: r.error };
  await audit({ action: "integrations.base.delete", entityType: "ai_base", entityId: id, spaceId: null });
  revalidatePath("/admin/integracoes");
  return { ok: true };
}

// ──────────────────────────── Credenciais ───────────────────────────────────
// Validação, mescla com o segredo gravado e cifra: base-rules + base-core.
export async function saveCredential(input: unknown): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = credSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { id, name, auth_type, active } = parsed.data;

  const supabase = await createClient();
  let createdBy: string | null = null;
  if (!id) {
    const { data: { user } } = await supabase.auth.getUser();
    createdBy = user?.id ?? null;
  }
  const r = await saveCredentialCore(supabase, createAdminClient(), parsed.data, createdBy);
  if (!r.ok) return { ok: false, error: r.error };

  await audit({
    action: id ? "integrations.credential.update" : "integrations.credential.create",
    entityType: "ai_base_credential",
    entityId: r.id,
    spaceId: null,
    after: { name, auth_type, active, segredoAtualizado: r.segredoAtualizado ?? false },
  });
  revalidatePath("/admin/integracoes");
  return { ok: true, id: r.id };
}

export async function deleteCredential(id: string): Promise<IntegResult> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const supabase = await createClient();
  const r = await deleteCredentialCore(supabase, id);
  if (!r.ok) return { ok: false, error: r.error };
  await audit({ action: "integrations.credential.delete", entityType: "ai_base_credential", entityId: id, spaceId: null });
  revalidatePath("/admin/integracoes");
  return { ok: true };
}

// ───────────── Leitura da credencial já gravada (voltar para a tela) ─────────
const lerCredSchema = z.object({
  credentialId: z.string().uuid(),
  /** `true` traz também os campos marcados como segredo. Fica no log. */
  comSegredo: z.boolean().default(false),
});

export type CredencialLida = {
  ok: true;
  /** Campos NÃO sensíveis (client_id, URL do token, scope, locatário…). */
  config: Record<string, string>;
  /** Só quando pedido explicitamente. Vazio caso contrário. */
  segredo: Record<string, string>;
  /** Quais chaves são sensíveis naquele tipo — a tela usa para mascarar. */
  secretas: string[];
};

/**
 * Devolve o que está GRAVADO numa credencial.
 *
 * Antes nada voltava: editar obrigava a redigitar tudo, inclusive `client_id` e
 * URL do token, que nunca foram segredo. O efeito prático era o oposto do
 * pretendido — como recadastrar era mais fácil que conferir, o caminho comum
 * passou a ser sobrescrever campos certos por engano.
 *
 * O corte segue a marca `secret` de cada campo:
 *
 *   • CONFIGURAÇÃO volta sempre. Não é segredo, e escondê-la só atrapalha.
 *   • SEGREDO volta com `comSegredo`, e cada leitura vira registro no log de
 *     auditoria — quem viu, qual credencial e quando.
 *
 * A TELA hoje pede `comSegredo: true` na abertura (decisão do Igor, 11/08/2026:
 * tudo à vista para conferir os dados durante a validação das integrações). O
 * parâmetro continua existindo porque o corte é real e a volta é de uma linha —
 * ver a nota no topo do `CredentialDialog`.
 *
 * Exige `integrations.manage`, a mesma permissão que já permite SUBSTITUIR o
 * segredo. Vale registrar a diferença: substituir só quebra a integração,
 * enquanto revelar entrega um segredo que funciona fora daqui. Se um dia isso
 * precisar de papel mais alto, o ponto de mudança é a linha abaixo.
 */
export async function lerCredencial(input: unknown): Promise<IntegResult | CredencialLida> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = lerCredSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { credentialId, comSegredo } = parsed.data;

  const supabase = await createClient();
  const { data: cred } = await supabase
    .from("ai_base_credentials")
    .select("id, name, auth_type, base_id, provider, is_global")
    .eq("id", credentialId)
    .maybeSingle();
  if (!cred) return { ok: false, error: "Credencial não encontrada." };
  // Campos `meta` moram em COLUNA, não no blob — voltam junto da configuração
  // para o formulário abrir com o valor certo. Sem isto, reabrir e salvar
  // desmarcava "usar em todas as bases" sem ninguém tocar no campo.
  const meta: Record<string, string> = {
    ...(cred.provider ? { provider: cred.provider } : {}),
    is_global: cred.is_global ? "1" : "",
  };

  const tipo = cred.auth_type as AuthType;
  const secretas = chavesSecretas(tipo);
  // `ai_base_credential_secrets` é deny-all: só o service-role lê. O portão de
  // permissão é o `garantirPermissao()` acima, não a RLS desta tabela.
  const admin = createAdminClient();
  const { data: sec } = await admin
    .from("ai_base_credential_secrets")
    .select("secret_enc")
    .eq("credential_id", credentialId)
    .maybeSingle();

  if (!sec?.secret_enc) return { ok: true, config: meta, segredo: {}, secretas };

  const claro = tryDecryptSecret(sec.secret_enc);
  if (!claro) {
    // Chave-mestra trocada sem reencriptar: dizer "sem credencial" faria a
    // pessoa recadastrar por cima de um blob que talvez ainda seja recuperável.
    return { ok: false, error: "As credenciais existem mas não puderam ser decifradas (a chave-mestra mudou?)." };
  }
  let blob: Record<string, unknown>;
  try {
    blob = JSON.parse(claro) as Record<string, unknown>;
  } catch {
    return { ok: false, error: "As credenciais gravadas estão corrompidas." };
  }

  const { config: configBlob, segredo } = separarCampos(tipo, blob);
  const config = { ...configBlob, ...meta };
  if (!comSegredo) return { ok: true, config, segredo: {}, secretas };

  await audit({
    action: "integrations.credential.reveal",
    entityType: "ai_base_credential",
    entityId: credentialId,
    spaceId: null,
    after: { nome: cred.name, campos: Object.keys(segredo) },
  });
  return { ok: true, config, segredo, secretas };
}

// ─────────────────────── Teste de saúde da base ─────────────────────────────
/**
 * Diagnostica uma base: configuração + uma chamada REAL ao servidor de token.
 *
 * Nasceu do caso `stefanini-dev`, que falhava numa ferramenta por um campo
 * opcional em branco na credencial — três telas longe da mensagem de erro, e
 * invisível até alguém usar o chat. O teste traz essa descoberta para o momento
 * do cadastro, que é quando dá para corrigir barato.
 *
 * Profundidade: vai até OBTER O TOKEN, e para aí. Chamar uma ferramenta de
 * verdade exigiria uma identidade (usuário, empresa, matrícula) que o admin não
 * tem — inventar uma daria um erro de negócio que ninguém sabe interpretar. O
 * token prova o que este cadastro controla: URL, client id/secret e o estilo de
 * autenticação. O resto é dado do cliente.
 */
export async function testarBase(input: unknown): Promise<
  IntegResult | { ok: true; passos: Passo[]; resumo: string; falhou: boolean }
> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };
  const parsed = z.object({ baseId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Base inválida." };

  const supabase = await createClient();
  const { data: base } = await supabase
    .from("ai_bases")
    .select("id, base_code, active, base_url, credential_id")
    .eq("id", parsed.data.baseId)
    .maybeSingle();
  if (!base) return { ok: false, error: "Base não encontrada." };

  const { data: cred } = base.credential_id
    ? await supabase
        .from("ai_base_credentials")
        .select("id, name, auth_type, active")
        .eq("id", base.credential_id)
        .maybeSingle()
    : { data: null };

  // Ferramentas HABILITADAS nesta base — é o que decide quais campos de
  // credencial deixaram de ser opcionais.
  const { data: vinculos } = await supabase
    .from("ai_base_tools")
    .select("tool:ai_tools(key, name, params, active)")
    .eq("base_id", base.id)
    .eq("enabled", true);
  type Emb = { tool: { key: string; name: string; params: unknown; active: boolean } | null };
  const tools: ToolDiag[] = ((vinculos ?? []) as unknown as Emb[])
    .map((v) => v.tool)
    .filter((t): t is NonNullable<Emb["tool"]> => !!t && t.active)
    .map((t) => ({
      key: t.key,
      name: t.name,
      params: (Array.isArray(t.params) ? t.params : []) as ToolDiag["params"],
    }));

  // Campos gravados na credencial (só os NOMES entram no diagnóstico).
  let camposCred: string[] = [];
  let blob: Record<string, string> | null = null;
  if (cred) {
    const { data: sec } = await createAdminClient()
      .from("ai_base_credential_secrets")
      .select("secret_enc")
      .eq("credential_id", cred.id)
      .maybeSingle();
    const claro = sec?.secret_enc ? tryDecryptSecret(sec.secret_enc) : null;
    if (claro) {
      try {
        blob = JSON.parse(claro) as Record<string, string>;
        camposCred = Object.keys(blob).filter((k) => String(blob![k] ?? "").trim() !== "");
      } catch { /* blob corrompido: cai no passo de campos faltando, que é verdade */ }
    }
  }

  const passos = passosDeConfiguracao(base, cred, camposCred, tools);

  // ── Rede: pedir o token de verdade ────────────────────────────────────────
  // Só quando a configuração permite. Tentar sem credencial daria um erro de
  // rede que esconde a causa real, que os passos acima já nomearam.
  if (cred?.auth_type === "oauth2" && blob && !temFalha(passos)) {
    const inicio = Date.now();
    try {
      // `invalidateOAuthToken` antes: sem isso o cache devolveria um token de
      // minutos atrás e o teste passaria mesmo com a credencial já trocada por
      // uma errada — o pior resultado possível num diagnóstico.
      invalidateOAuthToken(cred.id);
      await getOAuthToken(cred.id, blob);
      passos.push({
        nome: "Autenticação (OAuth)",
        estado: "ok",
        detalhe: `Token obtido em ${Date.now() - inicio} ms.`,
      });
    } catch (e) {
      passos.push({
        nome: "Autenticação (OAuth)",
        estado: "erro",
        detalhe:
          `${e instanceof Error ? e.message : String(e)} — confira URL do token, Client ID e Client Secret. ` +
          `HTTP 401 costuma ser segredo errado; 404, URL errada.`,
      });
    }
  } else if (cred && cred.auth_type !== "oauth2") {
    passos.push({
      nome: "Autenticação",
      estado: "ok",
      detalhe: `Tipo "${cred.auth_type}" não tem servidor de token para testar daqui.`,
    });
  }

  return { ok: true, passos, resumo: resumo(passos), falhou: temFalha(passos) };
}

// ─────────────────────────────────────────────────────────────────────────────
// ÁREA DE GESTÃO — o bloco PL/SQL que o operador cola no APEX do cliente
// ─────────────────────────────────────────────────────────────────────────────

export type BlocoGestao =
  | { ok: true; bloco: string; criadaEm: string | null; emitidaAgora: boolean }
  | { ok: false; error: string };

const MSG_FALHA: Record<string, string> = {
  base_nao_encontrada: "Base não encontrada.",
  espaco_nao_encontrado:
    'O espaço "natcorp" (Painel do Operador) não existe. A área de gestão vive nele.',
  indecifravel:
    "A chave gravada não abre — sinal de que APP_ENCRYPTION_KEY mudou. Use Rotacionar para emitir outra, sabendo que a área de gestão deste cliente fica fora do ar até o bloco do APEX ser atualizado.",
  falha_ao_gravar: "Falha ao gravar a chave.",
};

/**
 * O bloco pronto para colar. Emite a chave se a base ainda não tiver — é o que
 * cobre as bases cadastradas ANTES desta tela existir, sem pedir nada a ninguém.
 */
export async function blocoGestaoAction(baseId: string): Promise<BlocoGestao> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };

  const r = await garantirChaveDaBase({ baseId });
  if (ehFalha(r)) return { ok: false, error: MSG_FALHA[r.erro] ?? "Falha ao obter a chave." };

  return {
    ok: true,
    bloco: montarBlocoApex({
      chave: r.chave,
      widgetKey: await widgetKeyDoEspaco(),
      site: siteDaGestao(),
    }),
    criadaEm: r.criadaEm,
    emitidaAgora: r.novo,
  };
}

/**
 * Rotação. Separada de propósito, e destrutiva de propósito.
 *
 * Trocar a chave derruba a área de gestão daquele cliente até alguém abrir o
 * APEX dele e substituir a constante. Não é reversível por aqui (a anterior não
 * fica guardada), e o efeito é visível para o cliente final — por isso vive em
 * outro botão, com confirmação própria, e grava em `audit_log`.
 */
export async function rotacionarChaveGestaoAction(baseId: string): Promise<BlocoGestao> {
  const negado = await garantirPermissao();
  if (negado) return { ok: false, error: negado };

  const r = await garantirChaveDaBase({ baseId, forcar: true });
  if (ehFalha(r)) return { ok: false, error: MSG_FALHA[r.erro] ?? "Falha ao rotacionar." };

  // Sem `after`: o que mudou é um SEGREDO, e log de auditoria não é lugar de
  // guardar segredo. O que importa registrar é quem trocou, de qual base, quando.
  await audit({
    action: "integrations.base.gestao_key.rotate",
    entityType: "ai_base",
    entityId: baseId,
    spaceId: null,
    after: { rotacionada_em: new Date().toISOString() },
  });

  return {
    ok: true,
    bloco: montarBlocoApex({
      chave: r.chave,
      widgetKey: await widgetKeyDoEspaco(),
      site: siteDaGestao(),
    }),
    criadaEm: null,
    emitidaAgora: true,
  };
}
