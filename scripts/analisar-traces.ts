/**
 * ANÁLISE DAS FERRAMENTAS de cada pergunta (só leitura): lê ai_chat_traces de uma base a partir de um horário e mostra,
 * por turno, a pergunta, o desfecho, o tempo e cada passo (ferramenta, parâmetros, HTTP, tempo, quantidade de linhas).
 * Não imprime o conteúdo das respostas das APIs (dado de pessoa): só o tamanho e as chaves.
 *
 *   NODE_OPTIONS=--conditions=react-server npx tsx --env-file=.env.local scripts/analisar-traces.ts <base_code> <desde ISO> [--crua]
 */
import { createAdminClient } from "../src/lib/supabase/admin";

if (typeof (globalThis as { WebSocket?: unknown }).WebSocket === "undefined") {
  const { WebSocket } = await import("ws");
  (globalThis as { WebSocket?: unknown }).WebSocket = WebSocket;
}

const [base, desde] = process.argv.slice(2);
const CRUA = process.argv.includes("--crua");
const db = createAdminClient();
const { data, error } = await db.from("ai_chat_traces")
  .select("created_at, base_code, p_portal, p_perfil, pergunta, fonte, desfecho, duracao_ms, passos")
  .ilike("base_code", base ?? "").gte("created_at", desde ?? "").order("created_at");
if (error) { console.error(error.message); process.exit(1); }

const curto = (v: unknown, n = 160) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s && s.length > n ? s.slice(0, n) + "…" : s; };
function resumoResultado(r: unknown): string {
  if (r == null) return "—";
  if (Array.isArray(r)) return `${r.length} itens`;
  if (typeof r === "object") {
    const o = r as Record<string, unknown>;
    for (const k of ["items", "rows", "dados", "data", "resultado"]) if (Array.isArray(o[k])) return `${(o[k] as unknown[]).length} itens em ${k}`;
    return `objeto {${Object.keys(o).slice(0, 8).join(", ")}}`;
  }
  return `${String(r).length} caracteres`;
}

for (const t of data ?? []) {
  console.log(`\n■ ${t.created_at.slice(11, 19)} [${t.base_code} · ${t.p_portal} · ${t.p_perfil ?? "-"}] "${curto(t.pergunta, 120)}"`);
  console.log(`  desfecho: ${t.desfecho ?? "-"} · fonte: ${t.fonte ?? "-"} · ${t.duracao_ms ?? "?"} ms · ${(t.passos as unknown[]).length} passos`);
  for (const p of (t.passos as Record<string, unknown>[]) ?? []) {
    if (CRUA) { console.log("   ", curto(Object.fromEntries(Object.entries(p).filter(([k]) => !/result|resposta|conteudo|body/i.test(k))), 600)); continue; }
    const nome = p.passo ?? p.tool ?? p.ferramenta ?? p.nome ?? p.tipo ?? p.etapa ?? "?";
    if (p.passo !== undefined) { console.log(`   ${String(p.ms ?? "").padStart(6)} ms · ${p.passo}${p.info !== undefined ? " — " + curto(p.info, 260) : ""}`); continue; }
    const par = p.params ?? p.args ?? p.input ?? p.parametros;
    const st = p.status ?? p.http ?? p.http_status ?? p.ok;
    const ms = p.ms ?? p.duracao_ms ?? p.duration_ms;
    const extra = Object.keys(p).filter((k) => !["tool", "ferramenta", "nome", "tipo", "etapa", "params", "args", "input", "parametros", "status", "http", "http_status", "ok", "ms", "duracao_ms", "duration_ms"].includes(k));
    console.log(`   · ${nome}${par ? " " + curto(par, 220) : ""}${st !== undefined ? " → " + st : ""}${ms !== undefined ? " (" + ms + " ms)" : ""}` +
      (p.resultado ?? p.result ? " · " + resumoResultado(p.resultado ?? p.result) : "") + (extra.length ? `  [${extra.join(",")}]` : ""));
  }
}
console.log(`\n${data?.length ?? 0} turnos`);
