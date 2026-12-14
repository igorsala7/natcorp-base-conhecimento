import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { currentMaxLevel } from "@/lib/auth/roles";
import { hasEncryptionKey } from "@/lib/crypto/secrets";
import { SystemManager, type EmailRow } from "./system-manager";
import type { BackupRow, BackupSettingsRow } from "./backup-panel";
import { SemPermissao } from "@/components/ui/sem-permissao";
import { PageShell } from "@/components/ui/page-shell";

export const metadata: Metadata = { title: "Sistema" };

/**
 * Para onde foi cada aba que saiu de Sistema em 16/10/2026.
 *
 * Link salvo, favorito e resultado antigo do Cmd+K ainda apontam para
 * `?aba=ia` e `?aba=prompts`. Sem isto, a página abriria em E-mail sem dizer
 * nada, e a pessoa concluiria que a configuração de IA sumiu.
 */
const ABA_MUDOU_DE_LUGAR: Record<string, string> = {
  ia: "/admin/ia/tarefas",
  prompts: "/admin/ia/prompts",
};

/**
 * Configurações GERAIS do produto: e-mail, extensão de navegador e backup.
 * Diferente de `/admin/configuracoes`, que é por documentação. A IA tem item
 * próprio no menu desde 16/10/2026 (`/admin/ia`).
 *
 * Alterar SEGREDO exige Owner (100), exigência que o banco também aplica.
 */
export default async function SistemaPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { aba } = await searchParams;
  if (aba && ABA_MUDOU_DE_LUGAR[aba]) redirect(ABA_MUDOU_DE_LUGAR[aba]);

  const podeIa = await hasPermission("ai.configure", null);
  const podeIntegr = await hasPermission("integrations.manage", null);
  if (!podeIa && !podeIntegr) {
    return (
      <SemPermissao
        titulo="Sistema"
        oQue="acessar a configuração do sistema"
        permissao="ai.configure"
        papel="Admin técnico"
      />
    );
  }

  const canBackup = await hasPermission("system.backup", null);
  const supabase = await createClient();
  const [{ data: email }, nivel, { data: backups }, { data: backupSettings }] = await Promise.all([
    supabase.from("email_settings").select("*").maybeSingle(),
    currentMaxLevel(null),
    canBackup
      ? supabase.from("backup_jobs")
          .select("id, kind, status, progress, phase, bytes, tables_count, rows_count, files_count, error, created_at, source_backup_id")
          .order("created_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [] }),
    canBackup
      ? supabase.from("backup_settings").select("*").eq("id", true).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  // Token do GitHub vive numa tabela deny-all (só service-role lê). Só checamos presença.
  let githubTokenPresent = false;
  if (canBackup) {
    const { data: sec } = await createAdminClient().from("backup_secrets").select("github_token_enc").eq("id", true).maybeSingle();
    githubTokenPresent = Boolean(sec?.github_token_enc);
  }

  const emailRow: EmailRow = email
    ? {
        transport: email.transport,
        from_name: email.from_name,
        from_email: email.from_email,
        smtp_host: email.smtp_host,
        smtp_port: email.smtp_port,
        smtp_user: email.smtp_user,
        smtp_secure: email.smtp_secure,
      }
    : {
        transport: "off",
        from_name: "Base de Conhecimento",
        from_email: null,
        smtp_host: null,
        smtp_port: null,
        smtp_user: null,
        smtp_secure: true,
      };

  return (
    <PageShell
      titulo="Sistema"
      /* O subtítulo carrega o ESCOPO porque o nome não carrega: existem três
         telas de "configuração" no produto — esta (global), Preferências e
         Aparência (ambas por documentação). Só esta pode manter nome genérico,
         e só porque diz por extenso o que abrange. */
      descricao="Parametrizações gerais do produto — e-mail, extensão de navegador e backup. Vale para todas as documentações. A inteligência artificial tem item próprio no menu."
      largura="wide"
    >
      <SystemManager
        email={emailRow}
        isOwner={nivel >= 100}
        temChaveMestra={hasEncryptionKey()}
        canBackup={canBackup}
        backups={(backups ?? []) as BackupRow[]}
        backupSettings={
          (backupSettings as BackupSettingsRow | null) ?? {
            auto_enabled: false, frequency: "daily", hour: 3, weekday: 0,
            include_storage: true, retention_days: 30, last_run_at: null,
            github_repo: null, github_branch: "main", github_path: "backups",
          }
        }
        githubTokenPresent={githubTokenPresent}
      />
    </PageShell>
  );
}
