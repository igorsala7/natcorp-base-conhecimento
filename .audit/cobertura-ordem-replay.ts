/**
 * REPLAY do juiz de COBERTURA nos turnos reais: ordem de montagem × ordem do ranking.
 * Só leitura (traces + ai_tools) + chamadas ao modelo barato `query_rewrite`.
 *
 *   NODE_OPTIONS=--conditions=react-server npx tsx --env-file=.env.local .audit/cobertura-ordem-replay.ts <base> <desde ISO> [ate ISO]
 */
import { createAdminClient } from "../src/lib/supabase/admin";
import { catalogoCobre } from "../src/lib/integrations/cobertura";
import { ordenarCandidatasPorRanking } from "../src/lib/integrations/cobertura-prompt";

if (typeof (globalThis as { WebSocket?: unknown }).WebSocket === "undefined") {
  const { WebSocket } = await import("ws");
  (globalThis as { WebSocket?: unknown }).WebSocket = WebSocket;
}
const [base, desde, ate] = process.argv.slice(2);
const db = createAdminClient();
let q = db.from("ai_chat_traces").select("created_at, pergunta, passos").ilike("base_code", base!).gte("created_at", desde!).order("created_at");
if (ate) q = q.lte("created_at", ate);
const { data } = await q;
const { data: tools } = await db.from("ai_tools").select("key, name, description");
const info = new Map((tools ?? []).map((t) => [t.key, t]));
let mudou = 0, total = 0;
for (const t of data ?? []) {
  const ps = (t.passos as { passo?: string; info?: Record<string, unknown> }[]) ?? [];
  const topk = ps.find((p) => p.passo === "integracoes:top_k")?.info;
  const cob = ps.find((p) => p.passo === "integracoes:cobertura")?.info;
  const rank = ps.find((p) => p.passo === "integracoes:ranking")?.info?.rank as [string, number][] | undefined;
  if (!topk || !cob || cob.indefinido) continue;
  const keys = ((topk.mantidas as string[]) ?? []).map((s) => s.split(" ")[0]!);
  const cand = keys.map((k) => ({ key: k, name: info.get(k)?.name ?? k, description: info.get(k)?.description ?? "" }));
  const ord = ordenarCandidatasPorRanking(cand, rank);
  const antes = await catalogoCobre(t.pergunta as string, cand.slice(0, 6)); // comportamento antigo: 6 na ordem de montagem
  const depois = await catalogoCobre(t.pergunta as string, ord);
  total++;
  if (antes.cobre !== depois.cobre) mudou++;
  if (antes.cobre !== depois.cobre || process.env.TUDO) console.log(`${String(t.pergunta).slice(0, 70).padEnd(70)} | gravado=${cob.cobre} | montagem=${antes.cobre}(${antes.qual}) | ranking=${depois.cobre}(${depois.qual})`);
}
console.log(`\n${total} turnos julgados; veredito mudou em ${mudou}.`);
