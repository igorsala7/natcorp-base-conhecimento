import { createHash } from "node:crypto";
import type { ExecInput, ExecResult } from "./executor";
import { resolveParams } from "./params";
import { nomeSensivel } from "./run-log-sanitize";
import {
  ORACLE_LIMITE_LINHAS,
  ORACLE_SESSAO_PADRAO,
  bindsDaSessao,
  chamadaParaLog,
  identidadeDaSessao,
  interpretarChamada,
  montarResultado,
  schemaValido,
} from "./oracle-call";

/**
 * Executa uma ferramenta de destino ORACLE na conexão direta com o banco do cliente.
 *
 * Ordem de cada chamada, numa conexão do pool exclusivo da credencial:
 *   1. `CURRENT_SCHEMA` (quando a credencial define um dono);
 *   2. prelúdio de sessão (padrão `usuario.seta_user(:usuario)`) com a identidade do TOKEN;
 *   3. a chamada cadastrada, com os valores do modelo como BIND;
 *   4. COMMIT no sucesso, ROLLBACK no erro;
 *   5. limpeza do estado de pacote antes de devolver a conexão.
 *
 * O passo 2 roda em TODA chamada: o `seta_user` guarda o usuário na sessão do banco, e a
 * conexão do pool é reaproveitada. Sem ele, a chamada usaria o usuário da anterior. O
 * passo 5 é a segunda trava para o mesmo risco.
 */

/** O pedaço do driver que usamos. Injetável nos testes; em produção é o `oracledb`. */
export type OraConexao = {
  callTimeout?: number;
  execute(sql: string, binds?: Record<string, unknown>, opts?: Record<string, unknown>): Promise<{ outBinds?: Record<string, unknown> }>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  close(opts?: { drop?: boolean }): Promise<void>;
};
export type OraCursor = { getRows(n: number): Promise<Record<string, unknown>[]>; close(): Promise<void> };
export type OraDriver = {
  conexao(cfg: OraConfig): Promise<OraConexao>;
  /** Constantes de bind do driver (direção/tipo). */
  BIND_OUT: number;
  CURSOR: unknown;
  STRING: unknown;
  CLOB: unknown;
};

export type OraConfig = { chave: string; user: string; password: string; connectString: string };

const TIMEOUT_PADRAO_MS = 30_000;
/** Tamanho máximo de uma saída de texto (CLOB incluído). */
const MAX_TEXTO = 5_000_000;

let driverPadrao: OraDriver | null = null;

/** Driver real, carregado só quando uma ferramenta Oracle roda (o chat comum nem o importa). */
async function driverReal(): Promise<OraDriver> {
  if (driverPadrao) return driverPadrao;
  const mod = await import("oracledb");
  const oracledb = (mod as unknown as { default?: typeof mod }).default ?? mod;
  // CLOB volta como texto; linhas como objeto { COLUNA: valor }.
  oracledb.fetchAsString = [oracledb.CLOB];
  oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
  // A PROMISE do pool, não o pool: duas chamadas paralelas na primeira vez criariam
  // dois pools, e o órfão nunca seria fechado.
  const pools = new Map<string, Promise<import("oracledb").Pool>>();
  driverPadrao = {
    BIND_OUT: oracledb.BIND_OUT,
    CURSOR: oracledb.CURSOR,
    STRING: oracledb.STRING,
    CLOB: oracledb.CLOB,
    async conexao(cfg) {
      let pool = pools.get(cfg.chave);
      if (!pool) {
        pool = oracledb.createPool({
          user: cfg.user,
          password: cfg.password,
          connectString: cfg.connectString,
          poolMin: 0,
          poolMax: 4,
          poolIncrement: 1,
          poolTimeout: 120,
          queueTimeout: 15_000,
        });
        pools.set(cfg.chave, pool);
        // Falhou ao criar (rede, senha): não guarda, para a próxima chamada tentar de novo.
        pool.catch(() => pools.delete(cfg.chave));
      }
      return (await (await pool).getConnection()) as unknown as OraConexao;
    },
  };
  return driverPadrao;
}

/** Só para testes. */
export function __definirDriverOracle(d: OraDriver | null) {
  driverPadrao = d;
}

/** Chave do pool: muda quando a credencial muda (senha trocada abre um pool novo). */
function chavePool(credId: string, s: Record<string, string>): string {
  const h = createHash("sha256").update(JSON.stringify([s.user, s.password, s.connect_string])).digest("hex").slice(0, 16);
  return `${credId}:${h}`;
}

function falha(mensagem: string, extra?: Record<string, unknown>): ExecResult {
  return { ok: false, status: 0, data: { erro: mensagem, ...(extra ?? {}) } };
}

/** Mensagem do Oracle sem pilha nem dado de conexão. */
function mensagemOracle(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return (msg.split("\n")[0] ?? "").slice(0, 400);
}

export async function executarOracle(input: ExecInput & { driver?: OraDriver; limiteLinhas?: number }): Promise<ExecResult> {
  const cred = input.credential;
  const s = cred?.secret ?? {};
  if (!cred || !s.connect_string || !s.user || !s.password) {
    return falha("A conexão Oracle desta base não está configurada (endereço, usuário e senha).");
  }

  const nomes = input.tool.params.map((p) => p.nome);
  const chamada = interpretarChamada(input.tool.path_template, nomes);
  if ("erro" in chamada) return falha(`Ferramenta mal cadastrada: ${chamada.erro}`);

  const prelude = (s.sessao_sql ?? "").trim() || ORACLE_SESSAO_PADRAO;
  const bindsSessao = bindsDaSessao(prelude, identidadeDaSessao(input.identity as Record<string, string>));
  if ("erro" in bindsSessao) return falha(bindsSessao.erro);

  // Valores dos parâmetros: identidade, fixo, credencial e modelo, já com máscara.
  // O `local` não importa aqui (não há URL): junta tudo e casa pelo nome do bind.
  const b = resolveParams(input.tool.params, input.modelArgs, input.identity, s);
  const todos: Record<string, unknown> = { ...b.header, ...b.query, ...b.path, ...b.body };
  const porNome = new Map(Object.entries(todos).map(([k, v]) => [k.toLowerCase(), v]));

  const driver = input.driver ?? (await driverReal());
  const binds: Record<string, unknown> = {};
  for (const n of chamada.entradas) {
    const v = porNome.get(n);
    binds[n] = v === undefined || v === "" ? null : typeof v === "object" ? JSON.stringify(v) : v;
  }
  for (const o of chamada.saidas) {
    binds[o.nome] = o.cursor
      ? { dir: driver.BIND_OUT, type: driver.CURSOR }
      : { dir: driver.BIND_OUT, type: driver.STRING, maxSize: MAX_TEXTO };
  }

  const valoresLog = Object.fromEntries(chamada.entradas.map((n) => [n, binds[n]]));
  const log = chamadaParaLog(chamada.plsql, valoresLog, (n) => nomeSensivel(n, input.tool.params));
  const request = { method: input.tool.method, url: `oracle:${input.tool.path_template}`, urlSafe: `oracle:${input.tool.path_template}`, curl: log };

  const limite = input.limiteLinhas ?? ORACLE_LIMITE_LINHAS;
  let conn: OraConexao | null = null;
  let estragada = false;
  try {
    conn = await driver.conexao({ chave: chavePool(cred.id, s), user: s.user, password: s.password, connectString: s.connect_string });
    conn.callTimeout = input.timeoutMs ?? TIMEOUT_PADRAO_MS;

    const schema = schemaValido(s.schema);
    if (schema) await conn.execute(`alter session set current_schema = ${schema}`);
    await conn.execute(prelude, bindsSessao);

    const r = await conn.execute(chamada.plsql, binds);
    const out = r.outBinds ?? {};
    const linhasPorCursor: Record<string, { linhas: Record<string, unknown>[]; temMais: boolean }> = {};
    for (const o of chamada.saidas) {
      if (!o.cursor) continue;
      const cur = out[o.nome] as OraCursor | null | undefined;
      if (!cur) {
        linhasPorCursor[o.nome] = { linhas: [], temMais: false };
        continue;
      }
      try {
        const linhas = await cur.getRows(limite + 1);
        linhasPorCursor[o.nome] = { linhas: linhas.slice(0, limite), temMais: linhas.length > limite };
      } finally {
        await cur.close().catch(() => {});
      }
    }
    await conn.commit();
    return { ok: true, status: 200, data: montarResultado(chamada.saidas, out, linhasPorCursor), request };
  } catch (e) {
    estragada = true;
    if (conn) await conn.rollback().catch(() => {});
    const erro = conn ? `O banco recusou a chamada: ${mensagemOracle(e)}` : `Não foi possível conectar ao banco do cliente: ${mensagemOracle(e)}`;
    return { ok: false, status: conn ? 500 : 503, data: { erro }, request };
  } finally {
    if (conn) {
      // Estado de pacote (o usuário do seta_user) não pode seguir para o próximo pedido.
      if (!estragada) {
        try {
          await conn.execute("begin dbms_session.reset_package; end;");
        } catch {
          estragada = true;
        }
      }
      // Conexão que deu erro (ou não limpou) sai do pool em vez de voltar para ele.
      await conn.close(estragada ? { drop: true } : undefined).catch(() => {});
    }
  }
}
