/**
 * RECEBE DO PORTAL DO SISTEMA A CHAVE ORDS DA IA DE UMA BASE (Client ID e Secret do usuário técnico
 * "Assistente IA Natcorp") e a põe em uso no chatbot.
 *
 * Quem chama: o Portal do Sistema (natcorp-sistema/portal, servidor/ChavesIa.java), na mesma máquina,
 * depois de criar o client no ORDS da base com <OWNER>.PRC_API_CRIAR_CLIENT. O pedido chega pelo STDIN
 * (nunca por argumento: argumento aparece no `ps`). A resposta sai em UMA linha JSON no stdout, sem segredo.
 *
 *   echo '{"acao":"modulos","base_code":"incor-dev"}' | npx tsx --env-file=.env.local scripts/receber-credencial-portal.ts
 *   echo '{"acao":"gravar","base_code":"incor-dev","client_id":"…","client_secret":"…","token_url":"…","ords_nome":"…","ensaio":true}' | …
 *
 * Ações:
 *   estado   → {bases:[{base_code, ativa, base_url, credencial, token_url, ia}]}: o que cada base usa hoje.
 *   modulos  → {modulos:[…]}: primeiro segmento do caminho de cada ferramenta da base (o que o privilégio
 *              ORDS do client precisa cobrir). Só lê.
 *   gravar   → cria uma credencial NOVA para a base (`<Base> - Assistente IA`), com o Secret cifrado pela
 *              chave do app, e aponta a base para ela. A credencial antiga fica guardada e DESLIGADA, para
 *              voltar se for preciso. O `session_key` (a chave que as APIs do chatbot pedem na URL) vem
 *              da credencial atual: o portal não a conhece e ela não muda com o client.
 *              `ensaio:true` faz tudo dentro de uma transação e desfaz no fim.
 *
 * Não mexe em `ai_bases.active`: ligar ou desligar o chatbot de uma base é outra decisão.
 * Regra de ouro: o Secret nunca vai para stdout, stderr, log ou banco em claro.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { parseDbConfig } from "../src/lib/jobs/db-config";
import { encryptSecret, tryDecryptSecret } from "../src/lib/crypto/secrets";

const pg = createRequire(import.meta.url)("pg");

type Pedido = {
  acao: "estado" | "modulos" | "gravar";
  base_code?: string;
  client_id?: string;
  client_secret?: string;
  token_url?: string;
  ords_nome?: string;
  ensaio?: boolean;
};

const NOME_IA = "Assistente IA";

function responder(o: unknown, codigo = 0): never {
  process.stdout.write(JSON.stringify(o) + "\n");
  process.exit(codigo);
}

function falhar(erro: string, detalhe?: string): never {
  responder({ ok: false, erro, detalhe }, 1);
}

function lerSegredo(enc: string | null): Record<string, string> {
  const plano = tryDecryptSecret(enc);
  if (!plano) return {};
  try {
    const o = JSON.parse(plano);
    return o && typeof o === "object" ? o : {};
  } catch {
    return {};
  }
}

async function main() {
  let p: Pedido;
  try {
    p = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    falhar("pedido_invalido", "O pedido no stdin não é JSON.");
  }
  const code = String(p.base_code ?? "").trim();
  if (p.acao !== "estado" && !/^[a-z0-9-]{2,40}$/.test(code)) falhar("base_invalida", "base_code inválido.");

  const c = new pg.Client(parseDbConfig());
  await c.connect();
  try {
    if (p.acao === "estado") {
      const r = await c.query(
        `select b.base_code, b.active, b.base_url, cr.name, s.secret_enc
           from ai_bases b left join ai_base_credentials cr on cr.id = b.credential_id
           left join ai_base_credential_secrets s on s.credential_id = cr.id order by b.base_code`,
      );
      responder({
        ok: true,
        bases: r.rows.map((x: { base_code: string; active: boolean; base_url: string; name: string | null; secret_enc: string | null }) => ({
          base_code: x.base_code,
          ativa: x.active,
          base_url: x.base_url,
          credencial: x.name,
          token_url: lerSegredo(x.secret_enc).token_url ?? null,
          ia: (x.name ?? "").endsWith(NOME_IA),
        })),
      });
    }

    const base = (await c.query(`select id, base_code, name, credential_id, base_url from ai_bases where base_code = $1`, [code])).rows[0];
    if (!base) falhar("base_inexistente", `A base ${code} não existe no chatbot.`);

    if (p.acao === "modulos") {
      const r = await c.query(
        `select distinct split_part(trim(both '/' from t.path_template), '/', 1) m
           from ai_base_tools bt join ai_tools t on t.id = bt.tool_id
          where bt.base_id = $1 and bt.enabled and bt.credential_id is null and t.external_url is null
            and coalesce(t.path_template, '') <> '' order by 1`,
        [base.id],
      );
      responder({ ok: true, base_code: code, modulos: r.rows.map((x: { m: string }) => x.m).filter(Boolean) });
    }

    if (p.acao !== "gravar") falhar("acao_invalida", "Ação desconhecida.");

    const clientId = String(p.client_id ?? "").trim();
    const secret = String(p.client_secret ?? "");
    const tokenUrl = String(p.token_url ?? "").trim();
    if (!clientId || secret.length < 8) falhar("chave_invalida", "Client ID ou Secret ausente.");
    if (!/^https:\/\/[^/]+\/apex\/[a-z0-9_-]+\/[a-z0-9_-]+\/oauth\/token$/i.test(tokenUrl))
      falhar("token_url_invalida", "A URL do token deve ser https://<host>/apex/<caminho>/<alias>/oauth/token.");
    // A URL do token tem de ser do MESMO ambiente e cliente das ferramentas da base: foi exatamente esse
    // descasamento (homologação pedindo token à produção) que motivou a troca.
    const raizBase = String(base.base_url ?? "").replace(/\/+$/, "");
    if (!tokenUrl.startsWith(raizBase + "/")) falhar("ambiente_trocado", `A URL do token não é da base ${raizBase}.`);

    const atual = base.credential_id
      ? (await c.query(`select secret_enc from ai_base_credential_secrets where credential_id = $1`, [base.credential_id])).rows[0]
      : null;
    const anterior = lerSegredo(atual?.secret_enc ?? null);
    const segredo: Record<string, string> = { client_id: clientId, client_secret: secret, token_url: tokenUrl };
    if (anterior.session_key) segredo.session_key = anterior.session_key;

    await c.query("begin");
    const nome = `${base.name} - ${NOME_IA}`;
    // Reaproveita a credencial da IA desta base se já existir (rodar de novo troca o par, não duplica).
    const existente = (await c.query(`select id from ai_base_credentials where base_id = $1 and name = $2`, [base.id, nome])).rows[0];
    const credId: string = existente
      ? existente.id
      : (
          await c.query(
            `insert into ai_base_credentials (base_id, name, auth_type, active, is_global) values ($1, $2, 'oauth2', true, false) returning id`,
            [base.id, nome],
          )
        ).rows[0].id;
    await c.query(`update ai_base_credentials set active = true, updated_at = now() where id = $1`, [credId]);
    await c.query(
      `insert into ai_base_credential_secrets (credential_id, secret_enc, updated_at) values ($1, $2, now())
       on conflict (credential_id) do update set secret_enc = excluded.secret_enc, updated_at = now()`,
      [credId, encryptSecret(JSON.stringify(segredo))],
    );
    const antiga = base.credential_id && base.credential_id !== credId ? base.credential_id : null;
    await c.query(`update ai_bases set credential_id = $1, updated_at = now() where id = $2`, [credId, base.id]);
    // A antiga só é desligada se nenhuma outra base ainda a usa.
    if (antiga) {
      const usos = (await c.query(`select count(*)::int n from ai_bases where credential_id = $1`, [antiga])).rows[0].n;
      if (usos === 0) await c.query(`update ai_base_credentials set active = false, updated_at = now() where id = $1`, [antiga]);
    }
    // Auditoria num savepoint: se ela falhar, a troca da credencial NÃO pode cair junto.
    await c.query("savepoint auditoria");
    await c.query(
      `insert into audit_log (actor_id, action, entity_type, entity_id, after)
       values (null, 'integrations.credential.portal_ia', 'ai_base_credential', $1, $2)`,
      [credId, JSON.stringify({ base_code: code, ords_nome: p.ords_nome ?? null, token_url: tokenUrl, anterior: antiga, ensaio: !!p.ensaio })],
    ).catch(async () => { await c.query("rollback to savepoint auditoria"); });
    await c.query(p.ensaio ? "rollback" : "commit");
    responder({ ok: true, ensaio: !!p.ensaio, base_code: code, credencial: nome, credencial_id: credId, anterior: antiga, session_key: !!segredo.session_key });
  } catch (e) {
    await c.query("rollback").catch(() => {});
    // A mensagem do Postgres não carrega o Secret (ele só existe cifrado nos parâmetros).
    falhar("banco", (e as Error).message);
  } finally {
    await c.end().catch(() => {});
  }
}

main();
