import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { encryptSecret, tryDecryptSecret } from "@/lib/crypto/secrets";
import { garantirChaveDaBase, ehFalha } from "@/lib/tracking/chave-base";
import type { AuthType } from "@/lib/integrations/credentials";
import {
  erroDeCodigoDuplicado,
  erroDeGravacaoCredencial,
  prepararSegredo,
  mesclarSegredo,
  validarCredencial,
  type BaseInput,
  type BaseUpdateInput,
  type CredInput,
} from "@/lib/integrations/base-rules";

/**
 * Núcleo das bases de integração e das credenciais, SEM sessão, auditoria nem
 * revalidate. Quem chama já checou `integrations.manage` (admin por
 * requirePermission, API por authorize). `db` é o cliente do ator (usuário com
 * RLS, ou serviço na API). Ver docs/api-gestao-natcorp-sistema.md.
 */
export type IntegDb = SupabaseClient<Database>;

export type IntegErrorCode = "validation" | "duplicate" | "not_found" | "db_error";
export type IntegCoreResult = { ok: true; id: string } | { ok: false; error: string; code: IntegErrorCode };

/**
 * Sincroniza as documentações do chatbot da base (ordem = position). Devolve a
 * mensagem de erro ou null: antes o erro era descartado e uma falha no insert
 * deixava a base sem documentações com resposta "ok". Não é atômico (delete +
 * insert); a API de gestão deve preferir uma RPC transacional.
 */
export async function syncBaseSpaces(db: IntegDb, baseId: string, spaceIds: string[]): Promise<string | null> {
  const { error: delErr } = await db.from("ai_base_spaces").delete().eq("base_id", baseId);
  if (delErr) return delErr.message;
  const unicos = [...new Set(spaceIds)];
  if (unicos.length) {
    const { error } = await db
      .from("ai_base_spaces")
      .insert(unicos.map((space_id, i) => ({ base_id: baseId, space_id, position: i })));
    if (error) return error.message;
  }
  return null;
}

/**
 * A credencial PADRÃO da base autentica as ferramentas HTTP. Uma conexão Oracle ali
 * mandaria toda ferramenta HTTP da base para o executor Oracle, que as recusaria.
 */
async function recusarOracleComoPadrao(db: IntegDb, credentialId: string | null | undefined): Promise<IntegCoreResult | null> {
  if (!credentialId) return null;
  const { data } = await db.from("ai_base_credentials").select("auth_type").eq("id", credentialId).maybeSingle();
  if (data?.auth_type === "oracle") {
    return { ok: false, error: "A conexão Oracle não pode ser a credencial padrão da base: ela é usada só pelas ferramentas de destino Oracle.", code: "validation" };
  }
  return null;
}

export async function createBaseCore(db: IntegDb, input: BaseInput, createdBy: string | null): Promise<IntegCoreResult> {
  const recusa = await recusarOracleComoPadrao(db, input.credential_id);
  if (recusa) return recusa;
  const { data, error } = await db
    .from("ai_bases")
    .insert({
      base_code: input.base_code,
      name: input.name,
      base_url: input.base_url?.trim() || null,
      credential_id: input.credential_id ?? null,
      tool_routing: input.tool_routing,
      perfis_endpoint: input.perfis_endpoint?.trim() || null,
      perfis_campo: input.perfis_campo?.trim() || null,
      created_by: createdBy,
    })
    .select("id")
    .single();
  if (error || !data) {
    const duplicado = erroDeCodigoDuplicado(error);
    if (duplicado) return { ok: false, error: duplicado, code: "duplicate" };
    return { ok: false, error: `Falha ao criar: ${error?.message}`, code: "db_error" };
  }
  const erroDocs = await syncBaseSpaces(db, data.id, input.space_ids);
  if (erroDocs) {
    return { ok: false, error: `Base criada, mas as documentações não foram vinculadas: ${erroDocs}`, code: "db_error" };
  }
  /**
   * A chave da área de gestão nasce COM a base: uma base sem chave não abre a
   * área de gestão, e quem cadastra não tinha como saber que faltava um passo.
   * Falha aqui NÃO derruba o cadastro: a chave se resolve na própria tela.
   */
  const chave = await garantirChaveDaBase({ baseId: data.id });
  if (ehFalha(chave)) {
    console.error(`[gestao] base ${input.base_code} criada sem chave: ${chave.erro}`);
  }
  return { ok: true, id: data.id };
}

export async function updateBaseCore(db: IntegDb, input: BaseUpdateInput): Promise<IntegCoreResult> {
  const { id, base_code, name, active, base_url, credential_id, tool_routing, perfis_endpoint, perfis_campo, space_ids, widget_paineis } =
    input;
  const recusa = await recusarOracleComoPadrao(db, credential_id);
  if (recusa) return recusa;
  const { error } = await db
    .from("ai_bases")
    .update({
      base_code,
      name,
      active,
      base_url: base_url?.trim() || null,
      credential_id: credential_id ?? null,
      tool_routing,
      perfis_endpoint: perfis_endpoint?.trim() || null,
      perfis_campo: perfis_campo?.trim() || null,
      // `undefined` no formulário = "todos" e vira NULL; lista vazia = nenhum.
      // Confundir os dois trocaria "todos" por "nenhum" em toda base existente.
      widget_paineis: widget_paineis ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) {
    const duplicado = erroDeCodigoDuplicado(error);
    if (duplicado) return { ok: false, error: duplicado, code: "duplicate" };
    return { ok: false, error: `Falha ao salvar: ${error.message}`, code: "db_error" };
  }
  const erroDocs = await syncBaseSpaces(db, id, space_ids);
  if (erroDocs) {
    return { ok: false, error: `Base salva, mas as documentações não foram vinculadas: ${erroDocs}`, code: "db_error" };
  }
  return { ok: true, id };
}

/** Exclui a base. Credenciais (e segredos) e ativações caem por ON DELETE CASCADE. */
export async function deleteBaseCore(db: IntegDb, id: string): Promise<IntegCoreResult> {
  const { error } = await db.from("ai_bases").delete().eq("id", id);
  if (error) return { ok: false, error: `Falha ao excluir: ${error.message}`, code: "db_error" };
  return { ok: true, id };
}

/**
 * Cria/atualiza credencial + segredo cifrado. `adminDb` só LÊ o segredo atual
 * para a mescla (a tabela de segredos não é legível pelo usuário); a gravação
 * passa pela RPC `set_base_credential_secret` no cliente do ator.
 */
export async function saveCredentialCore(
  db: IntegDb,
  adminDb: IntegDb,
  input: CredInput,
  createdBy: string | null,
): Promise<IntegCoreResult & { segredoAtualizado?: boolean }> {
  const { id, baseId, name, active } = input;
  const authType = input.auth_type as AuthType;
  const prep = prepararSegredo(input.secret, authType);
  let secret = prep.secret;
  const { provider, isGlobal } = prep;

  // Mescla com o gravado só quando o tipo de auth não mudou: com tipo novo, o
  // blob antigo não descreve mais a mesma coisa.
  if (id && authType !== "none") {
    const { data: credAtual } = await adminDb.from("ai_base_credentials").select("auth_type").eq("id", id).maybeSingle();
    if (credAtual?.auth_type === authType) {
      const { data: sec } = await adminDb
        .from("ai_base_credential_secrets")
        .select("secret_enc")
        .eq("credential_id", id)
        .maybeSingle();
      secret = mesclarSegredo(secret, sec?.secret_enc ? tryDecryptSecret(sec.secret_enc) : null);
    }
  }

  const informouSegredo = Object.keys(secret).length > 0;
  const invalido = validarCredencial({ authType, provider, secret, nova: !id, siteUrl: process.env.NEXT_PUBLIC_SITE_URL });
  if (invalido) return { ok: false, error: invalido, code: "validation" };

  // 1) metadados
  let credId = id;
  if (credId) {
    const { error } = await db
      .from("ai_base_credentials")
      .update({ name, auth_type: authType, active, is_global: isGlobal, ...(provider ? { provider } : {}), updated_at: new Date().toISOString() })
      .eq("id", credId);
    if (error) return { ok: false, error: erroDeGravacaoCredencial(error, isGlobal), code: error.code === "23505" ? "duplicate" : "db_error" };
  } else {
    const { data, error } = await db
      .from("ai_base_credentials")
      .insert({ base_id: baseId, name, auth_type: authType, active, provider, is_global: isGlobal, created_by: createdBy })
      .select("id")
      .single();
    if (error) return { ok: false, error: erroDeGravacaoCredencial(error, isGlobal), code: error.code === "23505" ? "duplicate" : "db_error" };
    if (!data) return { ok: false, error: "Falha ao criar a credencial.", code: "db_error" };
    credId = data.id;
  }

  // 2) segredo (cifrado). 'none' não tem segredo → limpa.
  if (authType === "none") {
    await db.rpc("set_base_credential_secret", { p_credential_id: credId, p_secret_enc: null as unknown as string });
  } else if (informouSegredo) {
    const { error } = await db.rpc("set_base_credential_secret", {
      p_credential_id: credId,
      p_secret_enc: encryptSecret(JSON.stringify(secret)),
    });
    if (error) return { ok: false, error: `Falha ao gravar as credenciais: ${error.message}`, code: "db_error" };
  }
  return { ok: true, id: credId, segredoAtualizado: informouSegredo || authType === "none" };
}

/** Exclui a credencial. O segredo cai por ON DELETE CASCADE. */
export async function deleteCredentialCore(db: IntegDb, id: string): Promise<IntegCoreResult> {
  const { error } = await db.from("ai_base_credentials").delete().eq("id", id);
  if (error) return { ok: false, error: `Falha ao excluir: ${error.message}`, code: "db_error" };
  return { ok: true, id };
}
