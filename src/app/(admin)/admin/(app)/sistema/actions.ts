"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePermission, hasPermission } from "@/lib/auth/permissions";
import { currentMaxLevel } from "@/lib/auth/roles";
import { audit } from "@/lib/auth/audit";
import { encryptSecret } from "@/lib/crypto/secrets";
import { sendEmail } from "@/lib/email/send";
import { loadEmailWrapper } from "@/lib/email/template";
import { emailParagraph } from "@/lib/blocks/email-html";
import { BlockDocSchema } from "@/lib/blocks/schema";
import { normalizeDoc } from "@/lib/blocks/convert";

export type SysResult = { ok: true; msg?: string } | { ok: false; error: string };

/** Alterar SEGREDO é privilégio de Owner (100) — o banco também exige. */
async function exigirOwner(): Promise<string | null> {
  const nivel = await currentMaxLevel(null);
  return nivel >= 100 ? null : "Apenas o Owner pode alterar chaves e segredos.";
}

// ────────────────────────────── E-mail ─────────────────────────────────────

export async function saveEmailSettings(input: {
  transport: "off" | "brevo" | "smtp";
  fromName: string;
  fromEmail: string;
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpUser?: string | null;
  smtpSecure?: boolean;
  brevoKey?: string | null;
  smtpPass?: string | null;
}): Promise<SysResult> {
  try {
    await requirePermission("integrations.manage", null);
  } catch {
    return { ok: false, error: "Sem permissão para configurar integrações." };
  }
  const supabase = await createClient();

  const { error } = await supabase
    .from("email_settings")
    .update({
      transport: input.transport,
      from_name: input.fromName.trim() || "Base de Conhecimento",
      from_email: input.fromEmail.trim() || null,
      smtp_host: input.smtpHost?.trim() || null,
      smtp_port: input.smtpPort ?? null,
      smtp_user: input.smtpUser?.trim() || null,
      smtp_secure: input.smtpSecure ?? true,
      updated_at: new Date().toISOString(),
    })
    .eq("id", true);
  if (error) return { ok: false, error: `Falha ao salvar: ${error.message}` };

  for (const [campo, valor] of [
    ["brevo", input.brevoKey],
    ["smtp", input.smtpPass],
  ] as const) {
    if (!valor || !valor.trim()) continue;
    const negado = await exigirOwner();
    if (negado) return { ok: false, error: negado };
    const { error: e2 } = await supabase.rpc("set_email_secret", {
      p_campo: campo,
      p_valor_enc: encryptSecret(valor.trim()),
    });
    if (e2) return { ok: false, error: `Falha ao gravar o segredo: ${e2.message}` };
  }

  await audit({ action: "space.update", entityType: "email_settings", entityId: "email", spaceId: null });
  revalidatePath("/admin/sistema");
  return { ok: true, msg: "Configuração de e-mail salva." };
}

/** Envia um e-mail de teste para o próprio usuário logado. */
export async function sendTestEmail(): Promise<SysResult> {
  try {
    await requirePermission("integrations.manage", null);
  } catch {
    return { ok: false, error: "Sem permissão." };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { ok: false, error: "Sua conta não tem e-mail." };

  // Aplica o template salvo — o teste vira a pré-visualização do design real.
  const wrap = await loadEmailWrapper();
  const res = await sendEmail({
    to: user.email,
    subject: "Teste de envio — Base de Conhecimento",
    html: wrap(
      emailParagraph("Se você recebeu esta mensagem, o envio de e-mail está funcionando. ✅") +
        emailParagraph(
          "Este é o layout do seu template de e-mail aplicado ao corpo da mensagem — é assim que os convites, confirmações e novidades vão chegar.",
        ),
    ),
    text: "Se você recebeu esta mensagem, o envio de e-mail está funcionando.",
  });
  return res.ok
    ? { ok: true, msg: `Enviado para ${user.email} via ${res.via}. Confira a caixa de entrada.` }
    : { ok: false, error: res.reason };
}

/** Salva o template de e-mail (BlockDoc) da instalação em email_settings. */
export async function saveEmailTemplate(doc: unknown): Promise<SysResult> {
  try {
    await requirePermission("integrations.manage", null);
  } catch {
    return { ok: false, error: "Sem permissão para configurar integrações." };
  }
  const parsed = BlockDocSchema.safeParse(doc);
  if (!parsed.success) return { ok: false, error: "Template inválido." };
  const { blocks } = normalizeDoc(parsed.data);

  const supabase = await createClient();
  const { error } = await supabase
    .from("email_settings")
    .update({ template: { version: 2, blocks } as never, updated_at: new Date().toISOString() })
    .eq("id", true);
  if (error) return { ok: false, error: `Falha ao salvar o template: ${error.message}` };

  await audit({ action: "space.update", entityType: "email_settings", entityId: "email", spaceId: null });
  revalidatePath("/admin/sistema/email-template");
  return { ok: true, msg: "Template de e-mail salvo." };
}

/** A tela precisa saber SE há segredo gravado, nunca o valor. */
export async function secretsPresentes(): Promise<{
  brevo: boolean;
  smtp: boolean;
  providers: Record<string, boolean>;
}> {
  if (!(await hasPermission("ai.configure", null))) {
    return { brevo: false, smtp: false, providers: {} };
  }
  const admin = createAdminClient();
  const [{ data: keys }, { data: sec }] = await Promise.all([
    admin.from("ai_provider_keys").select("provider_id"),
    admin.from("email_secrets").select("brevo_api_key_enc, smtp_pass_enc").maybeSingle(),
  ]);
  return {
    brevo: !!sec?.brevo_api_key_enc,
    smtp: !!sec?.smtp_pass_enc,
    providers: Object.fromEntries((keys ?? []).map((k) => [k.provider_id, true])),
  };
}
