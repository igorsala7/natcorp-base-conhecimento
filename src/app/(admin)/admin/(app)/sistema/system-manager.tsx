"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, LayoutTemplate, DatabaseBackup, Puzzle, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Surface } from "@/components/ui/surface";
import { Tabs, useAbaAtual, type Aba as AbaUI } from "@/components/ui/tabs";
import { abasDaRota } from "@/lib/admin/mapa-rotas";
import { Field } from "@/components/ui/field";
import { Input, controlClass } from "@/components/ui/input";
import { saveEmailSettings, sendTestEmail } from "./actions";
import { BackupPanel, type BackupRow, type BackupSettingsRow } from "./backup-panel";
import { ExtensionPanel } from "./extension-panel";
import { Select } from "@/components/ui/select";

export type EmailRow = {
  transport: string;
  from_name: string;
  from_email: string | null;
  smtp_host: string | null;
  smtp_port: number | null;
  smtp_user: string | null;
  smtp_secure: boolean;
};

type Aba = "email" | "backup" | "extensao";

/**
 * O ícone fica AQUI, não no mapa de rotas.
 *
 * O mapa é dado puro e testável — importar `lucide-react` nele arrastaria o
 * pacote de ícones para dentro de todo teste que só quer saber se as abas
 * batem. O rótulo e a permissão vêm de lá; a aparência é assunto da tela.
 */
const ICONE_DA_ABA: Record<string, LucideIcon | undefined> = {
  email: Mail,
  extensao: Puzzle,
  backup: DatabaseBackup,
};

export function SystemManager({
  email,
  isOwner,
  temChaveMestra,
  canBackup,
  backups,
  backupSettings,
  githubTokenPresent,
}: {
  email: EmailRow;
  isOwner: boolean;
  temChaveMestra: boolean;
  canBackup: boolean;
  backups: BackupRow[];
  backupSettings: BackupSettingsRow;
  githubTokenPresent: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  /**
   * A ABA MORA NA URL — e a lista vem do mapa de rotas.
   *
   * Eram duas falhas empilhadas. `useState` fazia o F5 voltar sempre para a
   * primeira aba, numa tela onde quem foi conferir um backup perde o lugar a
   * cada recarga; e o `mapa-rotas` declarava para esta rota uma aba "Chaves"
   * que nunca existiu aqui (as chaves são `/admin/chaves-api`). O Cmd+K
   * oferecia "Sistema › Chaves", montava a URL, e a tela abria em outra aba
   * sem dizer nada.
   *
   * Agora a barra e a paleta leem a MESMA lista, filtrada pelas mesmas
   * permissões — não há duas verdades para divergirem. IA e Prompts saíram
   * daqui em 16/10/2026: moram no item "Inteligência artificial" do menu.
   */
  const permissoesDaTela = useMemo(() => {
    const s = new Set<string>(["ai.configure"]);
    if (canBackup) s.add("system.backup");
    return s;
  }, [canBackup]);
  const abas: AbaUI[] = useMemo(
    () =>
      abasDaRota("/admin/sistema", permissoesDaTela).map((a) => ({
        key: a.key,
        label: a.rotulo,
        icon: ICONE_DA_ABA[a.key],
      })),
    [permissoesDaTela],
  );
  const aba = useAbaAtual(abas) as Aba;
  const [pending, startTransition] = useTransition();

  function run(fn: () => Promise<{ ok: boolean; msg?: string; error?: string }>) {
    startTransition(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.msg ?? "Feito.");
      else toast.error(r.error ?? "Falhou.");
      router.refresh();
    });
  }

  return (
    <div className="mt-6">
      <Tabs tabs={abas} aria-label="Áreas da configuração" />

      {!temChaveMestra && (
        <p className="mt-3 rounded-md border border-warning-line bg-warning-soft px-3 py-2 text-sm leading-relaxed text-warning">
          <strong className="font-medium">Chaves guardadas em texto simples.</strong> Sem{" "}
          <code>APP_ENCRYPTION_KEY</code> no servidor, as senhas de e-mail e as chaves de API ficam
          legíveis no banco — quem obtiver um dump lê todas. O acesso segue restrito, mas{" "}
          <strong className="font-medium">não use assim em produção</strong>. Ao definir a variável e
          salvar de novo, o segredo passa a ser cifrado; nada precisa ser refeito.
        </p>
      )}

      {aba === "backup" && canBackup ? (
        <BackupPanel backups={backups} settings={backupSettings} isOwner={isOwner} githubTokenPresent={githubTokenPresent} />
      ) : aba === "extensao" ? (
        <ExtensionPanel />
      ) : (
        <AbaEmail email={email} isOwner={isOwner} pending={pending} run={run} />
      )}
    </div>
  );
}

type Run = (fn: () => Promise<{ ok: boolean; msg?: string; error?: string }>) => void;

function AbaEmail({
  email,
  isOwner,
  pending,
  run,
}: {
  email: EmailRow;
  isOwner: boolean;
  pending: boolean;
  run: Run;
}) {
  const [f, setF] = useState({
    transport: email.transport as "off" | "brevo" | "smtp",
    fromName: email.from_name,
    fromEmail: email.from_email ?? "",
    smtpHost: email.smtp_host ?? "",
    smtpPort: email.smtp_port ?? 587,
    smtpUser: email.smtp_user ?? "",
    smtpSecure: email.smtp_secure,
    brevoKey: "",
    smtpPass: "",
  });

  return (
    <Surface elevation={1} padding="lg" className="mt-5 space-y-4">
      <Field label="Como enviar" htmlFor="transp">
        <Select id="transp" className={`${controlClass} h-10`} value={f.transport} onChange={(v) => setF({ ...f, transport: v as typeof f.transport })}>
          <option value="off">Desligado (não envia e-mail)</option>
          <option value="brevo">Brevo (API)</option>
          <option value="smtp">SMTP genérico</option>
        </Select>
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome do remetente" htmlFor="fn">
          <Input id="fn" value={f.fromName} onChange={(e) => setF({ ...f, fromName: e.target.value })} />
        </Field>
        <Field label="E-mail do remetente" htmlFor="fe" hint="Precisa ser um remetente verificado no provedor.">
          <Input id="fe" type="email" value={f.fromEmail} onChange={(e) => setF({ ...f, fromEmail: e.target.value })} placeholder="nao-responda@empresa.com" />
        </Field>
      </div>

      {f.transport === "brevo" && (
        <Field
          label="Chave da API do Brevo"
          htmlFor="bk"
          hint={isOwner ? "Deixe em branco para manter a atual." : "Somente o Owner pode alterar."}
        >
          <Input id="bk" type="password" autoComplete="off" disabled={!isOwner} value={f.brevoKey} onChange={(e) => setF({ ...f, brevoKey: e.target.value })} placeholder="xkeysib-…" />
        </Field>
      )}

      {f.transport === "smtp" && (
        <div className="space-y-3 rounded-lg border border-border p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Servidor" htmlFor="sh">
              <Input id="sh" value={f.smtpHost} onChange={(e) => setF({ ...f, smtpHost: e.target.value })} placeholder="smtp-relay.brevo.com" />
            </Field>
            <Field label="Porta" htmlFor="sp">
              <Input id="sp" type="number" value={f.smtpPort} onChange={(e) => setF({ ...f, smtpPort: Number(e.target.value) })} />
            </Field>
            <Field label="Usuário" htmlFor="su">
              <Input id="su" value={f.smtpUser} onChange={(e) => setF({ ...f, smtpUser: e.target.value })} />
            </Field>
            <Field label="Senha" htmlFor="ss" hint={isOwner ? "Em branco mantém a atual." : "Somente o Owner."}>
              <Input id="ss" type="password" autoComplete="off" disabled={!isOwner} value={f.smtpPass} onChange={(e) => setF({ ...f, smtpPass: e.target.value })} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-[var(--color-primary)]" checked={f.smtpSecure} onChange={(e) => setF({ ...f, smtpSecure: e.target.checked })} />
            Conexão segura (TLS) — desmarque só para a porta 587 com STARTTLS
          </label>
        </div>
      )}

      <div className="flex gap-2">
        <Button
          disabled={pending}
          onClick={() =>
            run(() =>
              saveEmailSettings({
                transport: f.transport,
                fromName: f.fromName,
                fromEmail: f.fromEmail,
                smtpHost: f.smtpHost,
                smtpPort: f.smtpPort,
                smtpUser: f.smtpUser,
                smtpSecure: f.smtpSecure,
                brevoKey: f.brevoKey || null,
                smtpPass: f.smtpPass || null,
              }),
            )
          }
        >
          Salvar
        </Button>
        <Button variant="secondary" disabled={pending || f.transport === "off"} onClick={() => run(() => sendTestEmail())}>
          <Mail className="size-4" /> Enviar e-mail de teste
        </Button>
        <Button asChild variant="secondary">
          <Link href="/admin/sistema/email-template">
            <LayoutTemplate className="size-4" /> Template de e-mail
          </Link>
        </Button>
      </div>
    </Surface>
  );
}
