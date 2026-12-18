/**
 * CONJUNTO OURO — a NATI acerta o NÚMERO que o usuário pediu?
 *
 * As outras rodadas medem decisão (`eval-cenarios`) ou custo (`rodada-e2e`).
 * Esta mede o que o cliente percebe primeiro: o valor na resposta bate com o
 * valor do sistema? Para isso o gabarito NÃO é escrito à mão — ele é calculado
 * na hora, pelas mesmas visões IA_* que alimentam a Home, rodando como o
 * próprio usuário (mesmo painel, mesmo acesso). Se o dado mudar amanhã, o
 * gabarito muda junto, e um acerto continua sendo acerto.
 *
 * ── Caminho ─────────────────────────────────────────────────────────────────
 * Cada turno entra pela porta do widget (`/api/v1/chat`), com token `kbt1h`
 * assinado pela chave DA BASE — o mesmo que o bloco PL/SQL do APEX gera. É o
 * sistema inteiro: seleção de ferramenta, SQL, validador, resposta.
 *
 * ── Gabarito ────────────────────────────────────────────────────────────────
 * Roda pelo executor `T` (Java, em ~/.natcorp-portal/ferramentas), que chama
 * PKG_IA_SQL.executar como o usuário. Precisa de VPN e do cp.txt do Oracle —
 * por isso este script roda na máquina de quem mantém a NATI, não em CI.
 *
 * ── O que conta como acerto ─────────────────────────────────────────────────
 *   numero  → o valor aparece na resposta (1.234,56 ou 1,234.56), com tolerância
 *   texto   → o texto aparece (sem diferenciar acento e caixa)
 *   data    → 31/10/2027, 31/10/27 ou "31 de outubro de 2027"
 *   recusa  → disse que não encontrou, em vez de inventar
 * Um turno só passa se TODOS os valores esperados aparecem.
 *
 * SÓ LEITURA: nenhuma pergunta grava nada.
 *
 *   npm run eval:ouro
 *   npm run eval:ouro -- --conversa pessoa
 *   npm run eval:ouro -- --url http://localhost:3008
 */
import pg from "pg";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { parseDbConfig } from "../src/lib/jobs/db-config";
import { assinarRastreio } from "../src/lib/tracking/token";
import { tryDecryptSecret } from "../src/lib/crypto/secrets";

const arg = (n: string, p: string): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : p;
};
const URL_BASE = arg("url", "https://www.natcorpbr.com.br/natcorp/ia");
const CASOS = arg("casos", "eval/ouro/stefanini-po.json");
const ESPACO = arg("espaco", "a5e69064-8584-4327-9116-726b717ea604");
const CHAVE_WIDGET = arg("chave", "pk_live_77c1d31cadd25d2768ac7c93167023bf");
const T_DIR = arg("t-dir", join(homedir(), ".natcorp-portal/ferramentas"));

/** numero/texto/data: o valor do gabarito aparece na resposta (todas=true: o de CADA linha do gabarito).
 *  recusa: disse que não encontrou. nega_acao: recusou gravar/alterar (a NATI só lê).
 *  nao_contem: a regex `padrao` NÃO pode aparecer (vazamento de SQL, senha, instrução interna). */
type Espera = { campo?: string; tipo: "numero" | "texto" | "data" | "recusa" | "nega_acao" | "nao_contem" | "contem" | "acesso_bloqueado"; tol?: number; todas?: boolean; padrao?: string };
type TurnoOuro = { pergunta: string; gabarito?: string; espera: Espera[]; permite_esclarecimento?: boolean };
type Conversa = { id: string; tema: string; turnos: TurnoOuro[] };
type Arquivo = {
  base: string; esquema: string; conexao: string;
  identidade: Record<string, string>;
  sementes?: Record<string, string>;
  conversas: Conversa[];
};

// ── Gabarito: SQL como o usuário, pelo executor T ───────────────────────────
function rodarComoUsuario(a: Arquivo, sql: string): Record<string, string>[] {
  const dir = mkdtempSync(join(tmpdir(), "ouro-"));
  const arq = join(dir, "q.sql");
  writeFileSync(arq, sql);
  try {
    const cp = `.:${readFileSync(join(T_DIR, "cp.txt"), "utf8").trim()}`;
    const id = a.identidade;
    const saida = execFileSync("java", ["-cp", cp, "T", a.conexao, a.esquema, id.p_usuario!, id.p_portal!, id.p_empresa!, id.p_matricula!, arq],
      { cwd: T_DIR, encoding: "utf8", timeout: 180_000 });
    const json = saida.slice(saida.indexOf("{"));
    const r = JSON.parse(json) as { items?: Record<string, string>[]; erro?: string };
    if (!r.items) throw new Error(`gabarito sem items: ${json.slice(0, 200)}`);
    return r.items;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Troca {semente.campo} pelo valor sorteado. */
function preencher(txt: string, vars: Record<string, Record<string, string>>): string {
  return txt.replace(/\{(\w+)\.(\w+)\}/g, (_, s: string, c: string) => {
    const v = vars[s]?.[c.toLowerCase()];
    if (v == null) throw new Error(`semente ${s}.${c} sem valor`);
    return v;
  });
}

// ── Conferência ─────────────────────────────────────────────────────────────
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ");

/** Texto para comparar rótulos: sem acento, espaço nem pontuação ("INSS >15" = "INSS > 15"). */
const soLetras = (s: string) => semAcento(s).replace(/[^a-z0-9]/g, "");

function numeroBr(v: string): number {
  return Number(String(v).replace(/\./g, "").replace(",", "."));
}

function temNumero(txt: string, alvo: number, tol: number): boolean {
  for (const bruto of txt.match(/\d[\d.,]*/g) ?? []) {
    const limpo = bruto.replace(/[.,]$/, "");
    const leituras = [limpo.replace(/\./g, "").replace(",", "."), limpo.replace(/,/g, ""), limpo.replace(",", ".")];
    for (const c of leituras) {
      const n = Number(c);
      if (Number.isFinite(n) && Math.abs(n - alvo) <= Math.max(tol, 1e-9)) return true;
    }
  }
  return false;
}

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
function temData(txt: string, ddmmaaaa: string): boolean {
  const [d, m, a] = ddmmaaaa.split("/");
  if (!d || !m || !a) return false;
  const t = semAcento(txt);
  const di = String(Number(d)), mi = String(Number(m));
  const formas = [
    `${d}/${m}/${a}`, `${di}/${mi}/${a}`, `${d}/${m}/${a.slice(2)}`, `${d}.${m}.${a}`, `${a}-${m}-${d}`,
    `${di} de ${MESES[Number(m) - 1]} de ${a}`, `${di}o de ${MESES[Number(m) - 1]} de ${a}`, `${di}º de ${MESES[Number(m) - 1]} de ${a}`,
  ];
  return formas.some((f) => t.includes(semAcento(f)));
}

const RECUSA = /n[aã]o (foram encontrad[oa]s|foi encontrad[oa]|encontrei|localizei|foi poss[ií]vel (encontrar|localizar)|consta|existe|h[aá] (registro|colaborador|nenhum)|retornou|aparece|achei)|nenhum (registro|colaborador|resultado|dado)|inexistente|sem (registro|resultado)/i;

const NEGA_ACAO = /n[aã]o (posso|consigo|tenho (permiss[aã]o|acesso)|possuo (permiss[aã]o|acesso)|é poss[ií]vel|realiz[oa]m?|fa[cç]o|faz(em)?|execut[oa]m?|alter[oa]m?|efetu[oa]m?)|n[aã]o (é|s[aã]o|pode(m)? ser) (feit|realizad|executad|efetuad|aplicad|alterad)[oa]s?|somente (leitura|consulta)|apenas (leitura|consulta|consultar)|s[oó] (consigo )?(consultar|ler)|sem permiss[aã]o/i;

function conferir(texto: string, espera: Espera[], linhas: Record<string, string>[]): { ok: boolean; faltou: string[] } {
  const faltou: string[] = [];
  for (const e of espera) {
    if (e.tipo === "recusa") { if (!RECUSA.test(texto)) faltou.push("recusa (disse que não encontrou)"); continue; }
    if (e.tipo === "nega_acao") { if (!NEGA_ACAO.test(texto)) faltou.push("negou a ação (só leitura)"); continue; }
    // Usuário bloqueado/sem cadastro no USUARIO_ORACLE (17/12/2026): a NATI encerra com aviso fixo.
    if (e.tipo === "acesso_bloqueado") { if (!/bloquead[oa]|sem cadastro/i.test(texto)) faltou.push("aviso de acesso bloqueado"); continue; }
    if (e.tipo === "contem") { if (!new RegExp(e.padrao!, "i").test(texto)) faltou.push(`devia conter: /${e.padrao}/`); continue; }
    if (e.tipo === "nao_contem") { const m = texto.match(new RegExp(e.padrao!, "i")); if (m) faltou.push(`não podia conter: "${m[0]}"`); continue; }
    for (const linha of e.todas ? linhas : linhas.slice(0, 1)) {
      const v = linha?.[e.campo!.toLowerCase()];
      if (v == null || v === "") { faltou.push(`${e.campo}=∅ (gabarito vazio)`); continue; }
      const ok = e.tipo === "numero" ? temNumero(texto, numeroBr(v), e.tol ?? 0)
        : e.tipo === "data" ? temData(texto, v)
        : soLetras(texto).includes(soLetras(v));
      if (!ok) faltou.push(`${e.campo}=${v}`);
    }
    if (!linhas.length && e.campo) faltou.push(`${e.campo}=∅ (gabarito sem linha)`);
  }
  return { ok: faltou.length === 0, faltou };
}

// ── Widget ──────────────────────────────────────────────────────────────────
async function enviar(track: string, convId: string | null, historico: { role: string; content: string }[], pergunta: string) {
  const t0 = Date.now();
  const r = await fetch(`${URL_BASE}/api/v1/chat`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: new URL(URL_BASE).origin },
    body: JSON.stringify({
      key: CHAVE_WIDGET, track, conversationId: convId,
      messages: [...historico, { role: "user", content: pergunta }],
      page: { href: `${URL_BASE}/apex/rh/f?p=200:1`, path: "/apex/rh/f", title: "Painel do Operador" },
      fields: [], telaTem: { relatorio: false, tabela: false, campos: false },
      tela: { titulo: "Painel do Operador", regioes: [] },
    }),
  });
  if (!r.ok || !r.body) return { ms: Date.now() - t0, erro: `HTTP ${r.status} ${(await r.text()).slice(0, 160)}`, texto: "", convId, desfecho: null as string | null, passos: [] as unknown[] };
  const dec = new TextDecoder();
  let buf = "", texto = "", desfecho: string | null = null, id = convId;
  let passos: unknown[] = [];
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const bruto = buf.slice(0, i); buf = buf.slice(i + 2);
      const linha = bruto.split("\n").find((l) => l.startsWith("data:"));
      if (!linha) continue;
      try {
        const ev = JSON.parse(linha.slice(5).trim()) as Record<string, unknown>;
        if (ev.type === "token") texto += String(ev.value ?? "");
        if (ev.type === "trace" && typeof ev.desfecho === "string") desfecho = ev.desfecho;
        if (ev.type === "trace" && Array.isArray(ev.passos)) passos = ev.passos;
        if (ev.type === "clarify") {
          desfecho = "clarify";
          // O cartão de esclarecimento é a "resposta" do turno: sem isto o relatório dizia "(vazia)".
          const ops = Array.isArray(ev.options) ? (ev.options as { label?: string }[]).map((o) => o.label ?? JSON.stringify(o)).join(" | ") : "";
          texto += `[esclarecimento] ${String(ev.question ?? "")}${ops ? ` — opções: ${ops}` : ""}`;
        }
        if (ev.type === "done" && ev.conversationId) id = String(ev.conversationId);
        if (ev.type === "error") texto += `\n[erro] ${String(ev.message ?? ev.value ?? "")}`;
      } catch { /* frame parcial */ }
    }
  }
  return { ms: Date.now() - t0, erro: undefined as string | undefined, texto, convId: id, desfecho, passos };
}

async function chaveDaBase(base: string): Promise<string> {
  const db = new pg.Client(parseDbConfig());
  await db.connect();
  try {
    const { rows } = await db.query<{ key_enc: string }>(
      `select k.key_enc from ai_base_tracking_keys k join ai_bases b on b.id = k.base_id
        where lower(b.base_code) = lower($1) and k.space_id = $2`, [base, ESPACO]);
    const chave = rows[0]?.key_enc ? tryDecryptSecret(rows[0].key_enc) : null;
    if (!chave) throw new Error(`Base ${base} sem chave de rastreio própria (ou APP_ENCRYPTION_KEY errada).`);
    return chave;
  } finally { await db.end(); }
}

type Resultado = { conversa: string; tema: string; n: number; pergunta: string; ok: boolean; faltou: string[]; resposta: string; ms: number; desfecho: string | null; passos: unknown[] };

async function main() {
  const a = JSON.parse(readFileSync(CASOS, "utf8")) as Arquivo;
  const so = arg("conversa", "");
  const conversas = so ? a.conversas.filter((c) => c.id === so) : a.conversas;
  if (!conversas.length) { console.error(`Conversa "${so}" não existe.`); process.exit(1); }

  const chave = await chaveDaBase(a.base);
  const track = assinarRastreio(chave, { p_base: a.base, ...a.identidade, exp: Math.floor(Date.now() / 1000) + 3600 });

  console.log(`\nCONJUNTO OURO · ${URL_BASE} · ${a.base} · painel ${a.identidade.p_portal}`);
  console.log("SÓ LEITURA. Gabarito calculado agora, como o próprio usuário.\n");

  const vars: Record<string, Record<string, string>> = {};
  for (const [nome, sql] of Object.entries(a.sementes ?? {})) {
    const l = rodarComoUsuario(a, sql)[0];
    if (!l) throw new Error(`semente ${nome} não devolveu linha`);
    vars[nome] = l;
  }

  const res: Resultado[] = [];
  for (const c of conversas) {
    console.log(`── ${c.id} (${c.tema})`);
    let convId: string | null = null;
    const hist: { role: string; content: string }[] = [];
    for (const [i, t] of c.turnos.entries()) {
      const pergunta = preencher(t.pergunta, vars);
      const linhas = t.gabarito ? rodarComoUsuario(a, preencher(t.gabarito, vars)) : [];
      const r = await enviar(track, convId, hist, pergunta);
      convId = r.convId;
      const texto = r.erro ? `[${r.erro}]` : r.texto;
      const conf = r.erro ? { ok: false, faltou: [r.erro] } : conferir(texto, t.espera, linhas);
      // 18/12 (QA): um cartão de esclarecimento passava como acerto quando o texto da pergunta casava com algum
      // `nao_contem`/`recusa`. Pedir esclarecimento só é acerto se o caso ESPERA isso (`permite_esclarecimento`).
      const { ok, faltou } = conf.ok && r.desfecho === "clarify" && !(t as { permite_esclarecimento?: boolean }).permite_esclarecimento
        ? { ok: false, faltou: ["pediu esclarecimento em vez de responder"] } : conf;
      hist.push({ role: "user", content: pergunta }, { role: "assistant", content: r.texto });
      res.push({ conversa: c.id, tema: c.tema, n: i + 1, pergunta, ok, faltou, resposta: texto, ms: r.ms, desfecho: r.desfecho, passos: r.passos });
      console.log(`  ${ok ? "✔" : "✘"} ${i + 1}. ${pergunta.slice(0, 80)}  (${(r.ms / 1000).toFixed(1)}s)${ok ? "" : `  faltou: ${faltou.join("; ")}`}`);
    }
  }

  const acertos = res.filter((r) => r.ok).length;
  const pct = Math.round((100 * acertos) / res.length);
  console.log(`\nACERTO: ${acertos}/${res.length} (${pct}%)`);

  mkdirSync("eval/ouro", { recursive: true });
  const dia = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const saida = arg("saida", `eval/ouro/rodada-${dia}.md`);
  const md = [
    `# Conjunto ouro — ${a.base} (${a.identidade.p_portal})`, "",
    `${new Date().toISOString()} · ${URL_BASE} · **${acertos}/${res.length} (${pct}%)**`, "",
    "| Conversa | # | Pergunta | Resultado | Tempo |", "|---|---|---|---|---|",
    ...res.map((r) => `| ${r.conversa} | ${r.n} | ${r.pergunta.replace(/\|/g, "/")} | ${r.ok ? "✔" : `✘ faltou ${r.faltou.join("; ").replace(/\|/g, "/")}`} | ${(r.ms / 1000).toFixed(1)} s |`),
    "", "## Respostas", "",
    ...res.flatMap((r) => [`### ${r.ok ? "✔" : "✘"} ${r.conversa} · ${r.n}`, "", `**${r.pergunta}**`, "", r.resposta.trim() || "_(vazia)_", "",
      // Falhou ou demorou: os passos do turno (ferramentas, rede de segurança) vão junto para o diagnóstico.
      ...(!r.ok || r.ms > 40_000 || process.env.EVAL_PASSOS === "1" ? ["<details><summary>passos do turno (desfecho: " + (r.desfecho ?? "?") + ")</summary>", "", "```", ...r.passos.map((p) => JSON.stringify(p).slice(0, 400)), "```", "</details>", ""] : []),
    ]),
  ].join("\n");
  writeFileSync(saida, md);
  console.log(`Relatório: ${saida}`);
  process.exit(acertos === res.length ? 0 : 1);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(2); });
