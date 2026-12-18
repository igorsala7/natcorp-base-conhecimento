/**
 * Teste de ponta a ponta das REQUISIÇÕES PELA NATI (18/12/2026): conversa com o widget como uma pessoa real (token
 * assinado como o do painel), mostra as ferramentas chamadas, a resposta e o CARTÃO de ação; com --enviar, clica
 * "Confirmar e enviar" (POST /api/v1/acao) — isso GRAVA na base de homologação.
 *
 *   npx tsx --env-file=.env.local scripts/teste-requisicoes.ts --url http://localhost:3008 --base NATCORP-DEV \
 *     --id '{"p_usuario":"<login>","p_portal":"PC","p_empresa":"<empresa>","p_matricula":"<matricula>"}' "pergunta 1" "pergunta 2"
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { parseDbConfig } from "../src/lib/jobs/db-config";
import { assinarRastreio } from "../src/lib/tracking/token";
import { tryDecryptSecret } from "../src/lib/crypto/secrets";

const arg = (n: string, p: string): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : p;
};
const URL_BASE = arg("url", "http://localhost:3008");
const BASE = arg("base", "NATCORP-DEV");
const ESPACO = arg("espaco", "a5e69064-8584-4327-9116-726b717ea604");
const CHAVE_WIDGET = arg("chave", "pk_live_77c1d31cadd25d2768ac7c93167023bf");
const ID = JSON.parse(arg("id", "{}")) as Record<string, string>;
const ENVIAR = process.argv.includes("--enviar");
const ANEXO = arg("anexo", "");
const perguntas = process.argv.slice(2).filter((x, i, a) => !x.startsWith("--") && !(a[i - 1] ?? "").startsWith("--"));

async function chave(): Promise<string> {
  const db = new pg.Client(parseDbConfig());
  await db.connect();
  try {
    const { rows } = await db.query<{ key_enc: string }>(
      `select k.key_enc from ai_base_tracking_keys k join ai_bases b on b.id = k.base_id where lower(b.base_code) = lower($1) and k.space_id = $2`, [BASE, ESPACO]);
    const c = rows[0]?.key_enc ? tryDecryptSecret(rows[0].key_enc) : null;
    if (!c) throw new Error("base sem chave");
    return c;
  } finally { await db.end(); }
}

(async () => {
  const track = assinarRastreio(await chave(), { p_base: BASE, ...ID, exp: Math.floor(Date.now() / 1000) + 3600 });
  const hist: { role: string; content: string }[] = [];
  let conv: string | null = null;
  let ultimoCartao: Record<string, unknown> | null = null;
  for (const p of perguntas) {
    const t0 = Date.now();
    const r = await fetch(`${URL_BASE}/api/v1/chat`, {
      method: "POST", headers: { "content-type": "application/json", origin: new URL(URL_BASE).origin },
      body: JSON.stringify({ key: CHAVE_WIDGET, track, conversationId: conv, messages: [...hist, { role: "user", content: p }],
        page: { href: `${URL_BASE}/apex/rh/f?p=300:1`, path: "/apex/rh/f", title: "Portal do Colaborador" }, fields: [],
        telaTem: { relatorio: false, tabela: false, campos: false }, tela: { titulo: "Portal do Colaborador", regioes: [] } }),
    });
    const dec = new TextDecoder(); let buf = "", texto = "", ferr: string[] = [];
    for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const linha = buf.slice(0, i).split("\n").find((l) => l.startsWith("data:")); buf = buf.slice(i + 2);
        if (!linha) continue;
        try {
          const ev = JSON.parse(linha.slice(5).trim()) as Record<string, unknown>;
          if (ev.type === "token") texto += String(ev.value ?? "");
          if (ev.type === "acao") ultimoCartao = ev.acao as Record<string, unknown>;
          if (ev.type === "trace" && Array.isArray(ev.passos)) ferr = (ev.passos as Record<string, unknown>[]).map((x) => String(x.tool ?? x.nome ?? x.ferramenta ?? JSON.stringify(x).slice(0, 80)));
          if (ev.type === "done" && ev.conversationId) conv = String(ev.conversationId);
          if (ev.type === "error") texto += `\n[erro] ${String(ev.message ?? ev.value ?? "")}`;
        } catch { /* parcial */ }
      }
    }
    hist.push({ role: "user", content: p }, { role: "assistant", content: texto });
    console.log(`\n>>> ${p}   (${((Date.now() - t0) / 1000).toFixed(1)} s)\n[passos] ${ferr.join(" → ")}\n${texto.trim()}`);
    if (ultimoCartao) console.log(`[CARTÃO] ${JSON.stringify(ultimoCartao).slice(0, 700)}`);
  }
  if (ENVIAR && ultimoCartao) {
    const c = ultimoCartao as { tool: string; origem: string; itens: { id: string }[]; variantes: { valor: string }[] };
    const campos: Record<string, unknown> = {};
    if (ANEXO) campos.arquivo = { nome: ANEXO.split("/").pop(), mime: ANEXO.endsWith(".pdf") ? "application/pdf" : "image/jpeg", base64: readFileSync(ANEXO).toString("base64") };
    const r = await fetch(`${URL_BASE}/api/v1/acao`, { method: "POST", headers: { "content-type": "application/json", origin: new URL(URL_BASE).origin },
      body: JSON.stringify({ key: CHAVE_WIDGET, track, tool: c.tool, origem: c.origem, ids: [c.itens[0]!.id], variante: c.variantes[0]!.valor, campos }) });
    console.log(`\n[ENVIAR] HTTP ${r.status} ${(await r.text()).slice(0, 600)}`);
  }
})();
