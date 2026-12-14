"use client";

import type { ReactNode } from "react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Gauge, ShieldCheck, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { controlClass } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { saveInfra } from "./infra-actions";
import { Termo } from "./_componentes/termo";

export type InfraData = {
  redis_rest_url: string | null;
  redis_token_present: boolean;
  max_concurrency_per_base: number | null;
  daily_token_cap_per_base: number | null;
  lease_ttl_seconds: number | null;
  cb_failures: number | null;
  cb_window_ms: number | null;
  cb_cooldown_ms: number | null;
};

const numOrNull = (s: string): number | null => {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? Math.floor(n) : null;
};

/**
 * Segundos na tela, milissegundos no banco.
 *
 * O banco e o código do disjuntor contam em ms; ninguém pensa "30000". A tela
 * mostra 30 segundos e converte ao salvar. Vazio continua vazio (= padrão do
 * código), nunca vira zero.
 */
const msParaS = (ms: number | null) => (ms == null ? "" : String(Math.round(ms / 1000)));
const sParaMs = (s: string): number | null => {
  const n = numOrNull(s);
  return n == null ? null : n * 1000;
};

/**
 * `termo` fica AO LADO do `<label>`, nunca dentro: dentro, o botão de ajuda
 * entra no nome do campo e o leitor de tela lê "… tokens: o que é isso?".
 */
function Campo({
  label,
  termo,
  hint,
  htmlFor,
  children,
}: {
  label: ReactNode;
  termo?: ReactNode;
  hint?: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium text-text">
        <label htmlFor={htmlFor}>{label}</label>
        {termo ? <> {termo}</> : null}
      </span>
      {children}
      {hint && <span className="text-xs text-text-muted">{hint}</span>}
    </div>
  );
}

function Grupo({ icone: Icone, titulo, texto, children }: { icone: typeof Gauge; titulo: ReactNode; texto: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-1">
      <h2 className="flex items-center gap-2 text-base font-semibold text-text">
        <Icone className="size-4 text-text-muted" aria-hidden="true" />
        {titulo}
      </h2>
      <p className="mt-1 max-w-[68ch] text-sm text-text-muted">{texto}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/**
 * LIMITES E PROTEÇÃO — o que segura o uso da IA quando algo sai do normal.
 *
 * Era o bloco "Infra / Escala", desenhado embaixo de TODAS as abas de Sistema
 * (até da de e-mail) e escrito para quem já sabe o que é um disjuntor. Os
 * campos são os mesmos e gravam igual; o texto agora diz o que cada um faz
 * por quem usa, e o Redis, que só a equipe técnica configura, ficou recolhido.
 */
export function InfraPanel({ infra, temChaveMestra }: { infra: InfraData; temChaveMestra: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();

  const [url, setUrl] = useState(infra.redis_rest_url ?? "");
  const [token, setToken] = useState("");
  const [limparToken, setLimparToken] = useState(false);
  const [conc, setConc] = useState(infra.max_concurrency_per_base?.toString() ?? "");
  const [cap, setCap] = useState(infra.daily_token_cap_per_base?.toString() ?? "");
  const [ttl, setTtl] = useState(infra.lease_ttl_seconds?.toString() ?? "");
  const [cbF, setCbF] = useState(infra.cb_failures?.toString() ?? "");
  const [cbW, setCbW] = useState(msParaS(infra.cb_window_ms));
  const [cbC, setCbC] = useState(msParaS(infra.cb_cooldown_ms));

  const redisAtivo = !!(infra.redis_rest_url && infra.redis_token_present);

  function salvar() {
    start(async () => {
      const r = await saveInfra({
        redis_rest_url: url.trim() || null,
        redis_token: limparToken ? "__clear__" : token,
        max_concurrency_per_base: numOrNull(conc),
        daily_token_cap_per_base: numOrNull(cap),
        lease_ttl_seconds: numOrNull(ttl),
        cb_failures: numOrNull(cbF),
        cb_window_ms: sParaMs(cbW),
        cb_cooldown_ms: sParaMs(cbC),
      });
      if (!r.ok) return toast.error(r.error);
      toast.success("Limites e proteção salvos.");
      setToken("");
      setLimparToken(false);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <p className="max-w-[72ch] text-sm text-text-muted">
        Estes valores valem para todos os clientes. Campo em branco usa o valor padrão do sistema, mostrado em cinza
        dentro do campo. Para dar um limite diferente a um cliente só, use{" "}
        <Link href="/admin/chaves-api" className="font-medium text-primary underline-offset-2 hover:underline">
          Chaves de API › Limites por base
        </Link>
        .
      </p>

      <Grupo
        icone={Gauge}
        titulo="Limites por cliente"
        texto="Evitam que um cliente sozinho ocupe a IA de todos ou gaste mais do que o combinado num dia."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo htmlFor="lim-conc" label="Pedidos ao mesmo tempo" hint="Quantas perguntas de um mesmo cliente a IA atende de uma vez. Acima disso, a pessoa recebe um aviso para tentar de novo em instantes. Padrão: 20.">
            <input id="lim-conc" className={controlClass} type="number" min={1} inputMode="numeric" value={conc} onChange={(e) => setConc(e.target.value)} placeholder="20" />
          </Campo>
          <Campo
            htmlFor="lim-cap"
            label="Limite de texto em 24 horas"
            termo={<Termo termo="tokens" />}
            hint="Quando o cliente passa deste total nas últimas 24 horas, a IA deixa de responder para ele até o total baixar. Em branco: sem limite."
          >
            <input id="lim-cap" className={controlClass} type="number" min={0} inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value)} placeholder="sem limite" />
          </Campo>
          <Campo htmlFor="lim-ttl" label="Tempo de espera de um pedido (segundos)" hint="Depois disso, um pedido travado libera a vaga para outro. Padrão: 120.">
            <input id="lim-ttl" className={controlClass} type="number" min={1} inputMode="numeric" value={ttl} onChange={(e) => setTtl(e.target.value)} placeholder="120" />
          </Campo>
        </div>
      </Grupo>

      <Grupo
        icone={ShieldCheck}
        titulo="Proteção contra falhas"
        texto={
          <>
            Se uma empresa de IA falhar várias vezes seguidas, o sistema para de chamá-la por um tempo e usa o modelo de{" "}
            <Termo termo="reserva" />, em vez de deixar cada pessoa esperar até dar erro.
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo htmlFor="cb-f" label="Falhas para pausar" hint="Quantas falhas seguidas fazem o sistema pausar a empresa. Padrão: 5.">
            <input id="cb-f" className={controlClass} type="number" min={1} inputMode="numeric" value={cbF} onChange={(e) => setCbF(e.target.value)} placeholder="5" />
          </Campo>
          <Campo htmlFor="cb-w" label="Contar as falhas dentro de (segundos)" hint="Falhas mais espaçadas que isso não contam juntas. Padrão: 30.">
            <input id="cb-w" className={controlClass} type="number" min={1} inputMode="numeric" value={cbW} onChange={(e) => setCbW(e.target.value)} placeholder="30" />
          </Campo>
          <Campo htmlFor="cb-c" label="Tempo de pausa (segundos)" hint="Depois disso, o sistema tenta a empresa de novo. Padrão: 20.">
            <input id="cb-c" className={controlClass} type="number" min={1} inputMode="numeric" value={cbC} onChange={(e) => setCbC(e.target.value)} placeholder="20" />
          </Campo>
        </div>
      </Grupo>

      <details className="rounded-xl border border-border bg-surface shadow-1">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 rounded-lg px-5 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <Server className="size-4 text-text-muted" aria-hidden="true" />
          <span className="text-base font-semibold text-text">Memória compartilhada (Redis)</span>
          <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${redisAtivo ? "bg-primary/10 text-primary" : "bg-surface-2 text-text-muted"}`}>
            {redisAtivo ? "Ligada" : "Desligada: cada servidor guarda a sua"}
          </span>
          <span className="w-full text-sm text-text-muted">Só para a equipe técnica. Faz os limites acima valerem igual em todos os servidores.</span>
        </summary>
        <div className="space-y-3 border-t border-border px-5 py-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo htmlFor="redis-url" label="Endereço (Redis REST URL)" hint="Vazio = cada servidor usa a própria memória.">
              <input id="redis-url" className={controlClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://SEU-BANCO.upstash.io" />
            </Campo>
            <Campo
              htmlFor="redis-token"
              label="Senha de acesso (REST TOKEN)"
              hint={
                !temChaveMestra
                  ? "Defina APP_ENCRYPTION_KEY no servidor para guardar a senha protegida."
                  : infra.redis_token_present
                    ? "Senha já gravada. Preencha só para trocar."
                    : "Cole o REST TOKEN do Upstash."
              }
            >
              <input
                id="redis-token"
                className={controlClass}
                type="password"
                autoComplete="off"
                value={token}
                disabled={limparToken || !temChaveMestra}
                onChange={(e) => setToken(e.target.value)}
                placeholder={infra.redis_token_present ? "•••••••• (gravada)" : ""}
              />
            </Campo>
          </div>
          {infra.redis_token_present && (
            <label className="inline-flex items-center gap-2 text-sm text-text-muted">
              <input type="checkbox" checked={limparToken} onChange={(e) => setLimparToken(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />
              Remover a senha e voltar para a memória de cada servidor
            </label>
          )}
        </div>
      </details>

      <div>
        <Button onClick={salvar} disabled={pending}>
          {pending ? "Salvando…" : "Salvar limites e proteção"}
        </Button>
      </div>
    </div>
  );
}
