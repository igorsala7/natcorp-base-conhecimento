/**
 * Mostra os passos dos turnos gravados em `ai_chat_traces` (o mesmo do /admin/logs),
 * para diagnosticar uma resposta ruim sem abrir o painel.
 *
 *   npm run -s trace -- "Quantas vagas abertas"          # turnos cuja pergunta começa assim
 *   npm run -s trace -- "Desligue o colaborador" --n 5    # últimos 5
 *
 * Esconde os passos verbosos (RAG, blocos do prompt, ranking); o resto sai em uma linha cada.
 */
import pg from "pg";
import { parseDbConfig } from "../src/lib/jobs/db-config";

const args = process.argv.slice(2);
const n = Number(args[args.indexOf("--n") + 1]) || 3;
const pergunta = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--n");
if (!pergunta) { console.error('uso: npm run -s trace -- "<início da pergunta>" [--n 3]'); process.exit(2); }

const OCULTOS = new Set(["rag", "prompt_blocks", "integracoes:ranking", "integracoes:sem_credencial_pessoal", "integracoes:dependencias", "integracoes:curl", "mensagem"]);

(async () => {
  const db = new pg.Client(parseDbConfig());
  await db.connect();
  try {
    const { rows } = await db.query(
      `select created_at, desfecho, duracao_ms, p_usuario, pergunta, passos from ai_chat_traces
        where pergunta like $1 order by created_at desc limit $2`, [`${pergunta}%`, n]);
    for (const r of rows.reverse()) {
      console.log(`\n===== ${r.created_at.toISOString()} · ${r.desfecho} · ${r.duracao_ms} ms · ${r.p_usuario ?? "?"} · ${String(r.pergunta).slice(0, 70)}`);
      for (const p of r.passos as { ms: number; passo: string; info?: unknown }[]) {
        if (OCULTOS.has(p.passo)) continue;
        console.log(`  ${String(p.ms).padStart(6)} ${p.passo} ${JSON.stringify(p.info ?? "").slice(0, 260)}`);
      }
    }
    if (!rows.length) console.log("nenhum turno com essa pergunta");
  } finally { await db.end(); }
})();
