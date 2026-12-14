"use client";

import { useState } from "react";
import { Aviso } from "@/components/ui/aviso";
import { KeyRound, Plus, Trash2, Cpu, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Input, controlClass } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { useConfirm } from "@/components/ui/confirm";
import { DataTable, DataHead, Th, Td, Tr } from "@/components/ui/data-table";
import { PROVIDER_LABEL, PROVIDER_HELP, PROVIDER_BASE_URL, type ProviderKind } from "@/lib/ai/catalog";
import { saveProvider, deleteProvider } from "../actions";
import { Termo } from "../_componentes/termo";
import { useAcao } from "../_componentes/use-acao";
import type { ContaIa } from "../_componentes/dados";

const VAZIO = { id: "", name: "", kind: "openai" as ProviderKind, baseUrl: "", active: true, apiKey: "" };

export function ContasView({
  base,
  contas,
  comChave,
  isOwner,
  temChaveMestra,
}: {
  base: string;
  contas: ContaIa[];
  comChave: Record<string, boolean>;
  isOwner: boolean;
  temChaveMestra: boolean;
}) {
  const { pendente, rodar } = useAcao();
  const { confirmar } = useConfirm();
  const [aberto, setAberto] = useState(false);
  const [form, setForm] = useState(VAZIO);

  function abrir(c?: ContaIa) {
    setForm(
      c
        ? { id: c.id, name: c.name, kind: c.kind as ProviderKind, baseUrl: c.base_url ?? "", active: c.active, apiKey: "" }
        : VAZIO,
    );
    setAberto(true);
  }

  return (
    <div className="space-y-4">
      {!temChaveMestra ? (
        <Aviso tom="erro" icone={ShieldAlert} titulo="As chaves estão guardadas sem proteção.">
          Falta a variável <code>APP_ENCRYPTION_KEY</code> no servidor; quem copiar o banco consegue ler todas as chaves.
          Não use assim em produção. Depois de definir a variável, salve cada chave de novo e ela passa a ser protegida.
        </Aviso>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-muted">
          {contas.length === 0 ? "Nenhuma conta cadastrada aqui." : `${contas.length} conta${contas.length > 1 ? "s" : ""} cadastrada${contas.length > 1 ? "s" : ""}.`}{" "}
          Cada uma é de uma empresa de IA <Termo termo="provedor" /> e usa uma <Termo termo="chave">chave de acesso</Termo>.
        </p>
        {!aberto ? (
          <Button size="sm" onClick={() => abrir()}>
            <Plus className="size-4" aria-hidden="true" /> Cadastrar conta
          </Button>
        ) : null}
      </div>

      {aberto ? (
        <section
          aria-labelledby="form-conta"
          className="space-y-4 rounded-lg border border-primary/40 bg-surface p-5 shadow-1"
        >
          <h2 id="form-conta" className="text-base font-semibold text-text">
            {form.id ? `Editar a conta "${form.name}"` : "Nova conta de IA"}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome da conta" htmlFor="c-nome" required hint="Um nome que ajude a reconhecer. Ex.: OpenAI produção.">
              <Input id="c-nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Empresa de IA (provedor)" htmlFor="c-tipo">
              <Select
                id="c-tipo"
                className={`${controlClass} h-10 w-full`}
                value={form.kind}
                onChange={(v) => setForm({ ...form, kind: v as ProviderKind })}
                options={(Object.keys(PROVIDER_LABEL) as ProviderKind[]).map((k) => ({ value: k, label: PROVIDER_LABEL[k] }))}
              />
            </Field>
          </div>

          <Field
            label="Chave de acesso (chave de API)"
            htmlFor="c-chave"
            hint={
              isOwner
                ? `${PROVIDER_HELP[form.kind]}. Deixe em branco para manter a chave atual. Depois de salva, ela nunca aparece de novo.`
                : "Só o dono da plataforma (Owner) pode colocar ou trocar chaves."
            }
          >
            <Input
              id="c-chave"
              type="password"
              autoComplete="off"
              disabled={!isOwner}
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              placeholder={form.id && comChave[form.id] ? "•••••••• (já gravada)" : "Cole a chave aqui"}
            />
          </Field>

          <details className="group rounded-md border border-border px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium text-text marker:text-text-muted">
              Opções avançadas
            </summary>
            <div className="mt-3">
              <Field
                label="Endereço da API (opcional)"
                htmlFor="c-url"
                hint={
                  PROVIDER_BASE_URL[form.kind]
                    ? `Em branco, usa ${PROVIDER_BASE_URL[form.kind]}. Preencha só se a TI pedir para passar por outro servidor (gateway ou proxy).`
                    : "Para gateway compatível: Azure OpenAI, LiteLLM ou proxy interno."
                }
              >
                <Input id="c-url" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} placeholder={PROVIDER_BASE_URL[form.kind] ?? "https://…"} />
              </Field>
            </div>
          </details>

          <label className="flex items-center gap-2 text-sm text-text">
            <input
              type="checkbox"
              className="size-4 accent-[var(--color-primary)]"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
            />
            Conta ativa (pode ser escolhida nas tarefas)
          </label>

          <div className="flex flex-wrap gap-2">
            <Button
              disabled={pendente}
              onClick={() =>
                rodar(
                  () =>
                    saveProvider({
                      id: form.id || undefined,
                      name: form.name,
                      kind: form.kind,
                      baseUrl: form.baseUrl,
                      active: form.active,
                      base,
                      apiKey: form.apiKey || null,
                    }),
                  (r) => {
                    if (r.ok) setAberto(false);
                  },
                )
              }
            >
              {pendente ? "Salvando…" : "Salvar conta"}
            </Button>
            <Button variant="ghost" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
          </div>
        </section>
      ) : null}

      {contas.length === 0 && !aberto ? (
        <EmptyState
          icon={Cpu}
          title={base ? "Este cliente não tem conta própria" : "Nenhuma conta de IA cadastrada"}
          description={
            base
              ? "Ele usa as contas do padrão. Cadastre uma conta só se o cliente quiser pagar o provedor direto."
              : "Enquanto não houver conta, o sistema usa a configuração do servidor (variáveis de ambiente), como sempre funcionou."
          }
          action={
            <Button size="sm" onClick={() => abrir()}>
              <Plus className="size-4" aria-hidden="true" /> Cadastrar a primeira conta
            </Button>
          }
        />
      ) : contas.length > 0 ? (
        <DataTable rotulo="Contas de IA">
          <DataHead>
            <Th>Nome</Th>
            <Th>Empresa</Th>
            <Th>Chave</Th>
            <Th>Situação</Th>
            <Th className="text-right">Ações</Th>
          </DataHead>
          <tbody>
            {contas.map((c) => (
              <Tr key={c.id}>
                <Td className="font-medium">{c.name}</Td>
                <Td>{PROVIDER_LABEL[c.kind as ProviderKind] ?? c.kind}</Td>
                <Td>
                  {comChave[c.id] ? (
                    <Badge tone="success">
                      <KeyRound className="size-3.5" aria-hidden="true" /> Chave gravada
                    </Badge>
                  ) : (
                    <Badge tone="warning">Sem chave: não funciona</Badge>
                  )}
                </Td>
                <Td>
                  <Badge tone={c.active ? "success" : "neutral"}>{c.active ? "Ativa" : "Desligada"}</Badge>
                </Td>
                <Td className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => abrir(c)}>
                      Editar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pendente}
                      aria-label={`Excluir a conta ${c.name}`}
                      onClick={async () => {
                        if (
                          await confirmar({
                            title: "Excluir conta de IA",
                            description: `Excluir "${c.name}"? As tarefas que usam esta conta voltam para a configuração do servidor.`,
                            tone: "danger",
                          })
                        )
                          rodar(async () => {
                            const r = await deleteProvider(c.id);
                            return r.ok ? { ok: true, msg: "Conta excluída." } : r;
                          });
                      }}
                    >
                      <Trash2 className="size-4 text-danger" aria-hidden="true" />
                    </Button>
                  </div>
                </Td>
              </Tr>
            ))}
          </tbody>
        </DataTable>
      ) : null}
    </div>
  );
}
