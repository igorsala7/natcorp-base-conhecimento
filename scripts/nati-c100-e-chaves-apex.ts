/**
 * NATI — base do cliente novo C100 (homologação) e chaves de rastreio para o APEX (CHATBOT_CREDENCIAIS).
 *
 *   NODE_OPTIONS=--conditions=react-server npx tsx --env-file=.env.local scripts/nati-c100-e-chaves-apex.ts estado
 *   … criar-c100            (ensaio: diz o que faria)
 *   … criar-c100 --gravar   (cria a base c100-dev INATIVA, espelhando a natcorp-dev; emite a chave de rastreio)
 *   … chaves                (JSON {base_code: chave} no STDOUT, para o carregador do Oracle ler pelo pipe)
 *
 * Decisão do Igor (15/12/2026): C100 é cliente novo; fica DESABILITADO no sistema (active=false) até ele ligar.
 *
 * O que vai junto na c100-dev (copiado da natcorp-dev): tool_routing, widget_paineis, perfis_campo/endpoint,
 * ferramentas (ai_base_tools, com as mesmas allowlists, credential_id nulo = herda a da base), espaços
 * (ai_base_spaces) e embeddings de roteamento (ai_tool_base_embeddings).
 * O que NÃO vai: credencial da natcorp-dev (a da c100-dev nasce vazia e inativa; o client ORDS sai pela tela
 * Chaves da IA do portal), documentações da base e regras de acesso (são do cliente).
 *
 * `estado` e `criar-c100` NUNCA imprimem chave. `chaves` imprime as chaves no stdout de propósito — só use com pipe.
 */
import { createAdminClient } from "../src/lib/supabase/admin";
import { garantirChaveDaBase, ehFalha, ESPACO_GESTAO } from "../src/lib/tracking/chave-base";
import { encryptSecret } from "../src/lib/crypto/secrets";

if (typeof (globalThis as { WebSocket?: unknown }).WebSocket === "undefined") {
  const { WebSocket } = await import("ws");
  (globalThis as { WebSocket?: unknown }).WebSocket = WebSocket;
}

const MODO = process.argv[2] ?? "estado";
const GRAVAR = process.argv.includes("--gravar");
const MODELO = "natcorp-dev";
const NOVA = { code: "c100-dev", name: "C100-DEV", url: "https://www.natcorpbr.com.br/apex/dev/c100" };
const db = createAdminClient();
const log = (s: string) => process.stderr.write(s + "\n");   // stdout fica livre para o JSON de `chaves`

const { data: espaco } = await db.from("spaces").select("id").eq("slug", ESPACO_GESTAO).maybeSingle();
if (!espaco) { log(`espaço ${ESPACO_GESTAO} não encontrado`); process.exit(1); }

async function estado() {
  const { data: bases } = await db.from("ai_bases").select("id, base_code, name, active, base_url, apps_schema, widget_paineis, tool_routing, credential_id").order("base_code");
  const { data: chaves } = await db.from("ai_base_tracking_keys").select("base_id, confirmada_em, updated_at").eq("space_id", espaco!.id);
  const porBase = new Map((chaves ?? []).map((c) => [c.base_id, c]));
  for (const b of bases ?? []) {
    const c = porBase.get(b.id);
    log(`${b.base_code.padEnd(14)} ativa=${String(b.active).padEnd(5)} chave_propria=${c ? "sim" : "NÃO"} confirmada=${c?.confirmada_em ? "sim" : "não"} apps_schema=${JSON.stringify(b.apps_schema)} paineis=${JSON.stringify(b.widget_paineis)} url=${b.base_url}`);
  }
}

async function criarC100() {
  const { data: m } = await db.from("ai_bases").select("*").eq("base_code", MODELO).single();
  if (!m) throw new Error(`modelo ${MODELO} não encontrado`);
  const { data: jaExiste } = await db.from("ai_bases").select("id, active").eq("base_code", NOVA.code).maybeSingle();
  const { data: tools } = await db.from("ai_base_tools").select("tool_id, enabled, portais, empresas, perfis, base_url").eq("base_id", m.id);
  const { data: espacos } = await db.from("ai_base_spaces").select("*").eq("base_id", m.id);
  const { data: embs } = await db.from("ai_tool_base_embeddings").select("*").eq("base_id", m.id);
  log(`modelo ${MODELO}: ${tools?.length ?? 0} ferramentas, ${espacos?.length ?? 0} espaços, ${embs?.length ?? 0} embeddings`);
  log(`${NOVA.code}: ${jaExiste ? "JÁ EXISTE (só completa o que faltar, mantém active=" + jaExiste.active + ")" : "será CRIADA com active=false"}  url=${NOVA.url}`);
  if (!GRAVAR) { log("ENSAIO: nada gravado (use --gravar)"); return; }

  const { data: base, error: e1 } = await db.from("ai_bases").upsert({
    base_code: NOVA.code, name: NOVA.name, base_url: NOVA.url, active: jaExiste ? jaExiste.active : false,
    tool_routing: m.tool_routing, widget_paineis: m.widget_paineis, perfis_campo: m.perfis_campo, perfis_endpoint: m.perfis_endpoint,
    apps_schema: null, flow_layout: m.flow_layout,   // apps_schema da NATCORP é dela (Carga de Dados); cliente novo nasce nulo
  }, { onConflict: "base_code" }).select("id").single();
  if (e1) throw e1;
  const baseId = base!.id;

  // credencial OAuth vazia e INATIVA: o client ORDS da IA sai pelo portal (Chaves da IA), sem passar por aqui
  const { data: jaCred } = await db.from("ai_base_credentials").select("id").eq("base_id", baseId).eq("auth_type", "oauth2").limit(1).maybeSingle();
  const { data: cred, error: e2 } = jaCred ? { data: jaCred, error: null }
    : await db.from("ai_base_credentials").insert({ base_id: baseId, name: `${NOVA.name} OAuth`, auth_type: "oauth2", active: false }).select("id").single();
  if (e2) throw e2;
  if (!jaCred) {
    await db.from("ai_base_credential_secrets").upsert({ credential_id: cred!.id, secret_enc: encryptSecret(JSON.stringify({ token_url: `${NOVA.url}/oauth/token`, client_id: "", client_secret: "", session_key: "" })) }, { onConflict: "credential_id" });
    await db.from("ai_bases").update({ credential_id: cred!.id }).eq("id", baseId);
  }

  const linhas = (tools ?? []).map((f) => ({ base_id: baseId, tool_id: f.tool_id, enabled: f.enabled, portais: f.portais, empresas: f.empresas, perfis: f.perfis, base_url: f.base_url ? NOVA.url : null, credential_id: null }));
  for (let i = 0; i < linhas.length; i += 200) { const { error } = await db.from("ai_base_tools").upsert(linhas.slice(i, i + 200), { onConflict: "base_id,tool_id" }); if (error) throw error; }
  for (const s of espacos ?? []) {
    const { base_id: _b, id: _i, created_at: _c, updated_at: _u, ...resto } = s as Record<string, unknown>;
    const { error } = await db.from("ai_base_spaces").upsert({ ...resto, base_id: baseId } as { base_id: string; space_id: string }, { onConflict: "base_id,space_id" }); if (error) throw error;
  }
  for (let i = 0; i < (embs ?? []).length; i += 100) {
    const lote = (embs ?? []).slice(i, i + 100).map((e) => { const { base_id: _b, id: _i, created_at: _c, updated_at: _u, ...resto } = e as Record<string, unknown>; return { ...resto, base_id: baseId }; });
    const { error } = await db.from("ai_tool_base_embeddings").upsert(lote as { base_id: string; tool_id: string; fonte_hash: string }[], { onConflict: "base_id,tool_id" }); if (error) throw error;
  }
  const k = await garantirChaveDaBase({ baseId });
  log(`${NOVA.code}: base ok, ${linhas.length} ferramentas, ${espacos?.length ?? 0} espaços, ${embs?.length ?? 0} embeddings, chave de rastreio ${ehFalha(k) ? "FALHOU: " + k.erro : k.novo ? "emitida" : "já existia"} (não impressa)`);
}

async function chaves() {
  const { data: bases } = await db.from("ai_bases").select("id, base_code").order("base_code");
  const out: Record<string, string> = {};
  for (const b of bases ?? []) {
    const k = await garantirChaveDaBase({ baseId: b.id });   // sem forcar: nunca troca a que existe
    if (ehFalha(k)) { log(`${b.base_code}: sem chave (${k.erro})`); continue; }
    if (k.novo) log(`${b.base_code}: chave EMITIDA agora`);
    out[b.base_code] = k.chave;
  }
  process.stdout.write(JSON.stringify(out));
  log(`${Object.keys(out).length} chaves no stdout`);
}

/** `liberar-paineis <code>...`: widget_paineis = NULL (todos os painéis). Não mexe em `active`. Decisão do Igor 15/12. */
async function liberarPaineis(codes: string[]) {
  for (const code of codes) {
    const { data: antes } = await db.from("ai_bases").select("id, active, widget_paineis").eq("base_code", code).maybeSingle();
    if (!antes) { log(`${code}: não existe`); continue; }
    const { error } = await db.from("ai_bases").update({ widget_paineis: null }).eq("id", antes.id);
    if (error) throw error;
    const { data: depois } = await db.from("ai_bases").select("active, widget_paineis").eq("id", antes.id).single();
    log(`${code}: painéis ${JSON.stringify(antes.widget_paineis)} → ${JSON.stringify(depois!.widget_paineis)} (todos) · ativa=${depois!.active}`);
  }
}

if (MODO === "liberar-paineis") await liberarPaineis(process.argv.slice(3).filter((a) => !a.startsWith("--")));
else if (MODO === "estado") await estado();
else if (MODO === "criar-c100") await criarC100();
else if (MODO === "chaves") await chaves();
else { log("modo: estado | criar-c100 [--gravar] | chaves"); process.exit(1); }
