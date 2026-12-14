import { describe, expect, it } from "vitest";
import { executarOracle, type OraConexao, type OraDriver } from "./oracle-exec";
import type { RuntimeTool } from "./executor";
import type { ToolParam } from "./tools";

type Passo = { sql: string; binds?: Record<string, unknown> };

function driverFalso(opts: { falharEm?: RegExp; outBinds?: Record<string, unknown> } = {}) {
  const passos: Passo[] = [];
  const eventos: string[] = [];
  const conn: OraConexao = {
    async execute(sql, binds) {
      passos.push({ sql, binds });
      if (opts.falharEm?.test(sql)) throw new Error("ORA-20001: recusado pela regra\nORA-06512: linha 3");
      if (/^begin PKG/i.test(sql) || /^begin :/i.test(sql)) return { outBinds: opts.outBinds ?? {} };
      return {};
    },
    async commit() {
      eventos.push("commit");
    },
    async rollback() {
      eventos.push("rollback");
    },
    async close(o) {
      eventos.push(o?.drop ? "close:drop" : "close");
    },
  };
  const driver: OraDriver = {
    BIND_OUT: 3003,
    CURSOR: "CURSOR",
    STRING: "STRING",
    CLOB: "CLOB",
    async conexao() {
      return conn;
    },
  };
  return { driver, passos, eventos, conn };
}

const p = (nome: string, extra: Partial<ToolParam> = {}): ToolParam => ({
  nome,
  descricao: "",
  tipo: "string",
  origem: "modelo",
  obrigatorio: false,
  local: "body",
  ...extra,
});

function tool(path_template: string, params: ToolParam[], method = "GET"): RuntimeTool {
  return { key: "t", name: "T", method, path_template, auth_type: "oracle", params };
}

const credential = {
  id: "c1",
  auth_type: "oracle" as const,
  secret: { connect_string: "h:1521/svc", user: "IA", password: "x", schema: "natcorp" },
};
const identity = { usuario: "JOAO", cod_empresa: "1", matricula: "77", portal: "PC" };

describe("executarOracle", () => {
  it("schema, seta_user com o usuário do TOKEN, chamada com binds, commit, limpeza", async () => {
    const f = driverFalso({ outBinds: { retorno: '{"saldo":10}' } });
    const r = await executarOracle({
      tool: tool(":retorno := PKG_AI.F(:p_matricula, :p_mes)", [
        p("p_matricula", { origem: "identidade", campoIdentidade: "matricula" }),
        p("p_mes"),
      ]),
      baseUrl: "oracle:",
      credential,
      modelArgs: { p_mes: "11/2026", usuario: "INVASOR" },
      identity,
      driver: f.driver,
    });
    expect(r.ok).toBe(true);
    expect(r.data).toEqual({ saldo: 10 });
    expect(f.passos.map((x) => x.sql)).toEqual([
      "alter session set current_schema = NATCORP",
      "begin usuario.seta_user(:usuario); end;",
      "begin :retorno := PKG_AI.F(:p_matricula, :p_mes); end;",
      "begin dbms_session.reset_package; end;",
    ]);
    // O usuário da sessão vem da identidade, nunca do que o modelo mandou.
    expect(f.passos[1]?.binds).toEqual({ usuario: "JOAO" });
    expect(f.passos[2]?.binds).toMatchObject({ p_matricula: "77", p_mes: "11/2026" });
    expect(f.eventos).toEqual(["commit", "close"]);
  });

  it("erro do banco: rollback, mensagem curta e conexão descartada do pool", async () => {
    const f = driverFalso({ falharEm: /^begin PKG/ });
    const r = await executarOracle({
      tool: tool("PKG_CHATBOT.PRC_GRAVA(:p_valor)", [p("p_valor")], "POST"),
      baseUrl: "oracle:",
      credential,
      modelArgs: { p_valor: "1" },
      identity,
      driver: f.driver,
    });
    expect(r.ok).toBe(false);
    expect(r.data).toEqual({ erro: "O banco recusou a chamada: ORA-20001: recusado pela regra" });
    expect(f.eventos).toEqual(["rollback", "close:drop"]);
    expect(f.passos.some((x) => /reset_package/.test(x.sql))).toBe(false);
  });

  it("cursor: lê até o limite e avisa que há mais", async () => {
    const linhas = [{ NOME: "A" }, { NOME: "B" }, { NOME: "C" }];
    let fechado = false;
    const cursor = {
      async getRows(n: number) {
        return linhas.slice(0, n);
      },
      async close() {
        fechado = true;
      },
    };
    const f = driverFalso({ outBinds: { cur_lista: cursor } });
    const r = await executarOracle({
      tool: tool("PKG_CHATBOT.PRC_LISTA(:cur_lista)", []),
      baseUrl: "oracle:",
      credential,
      modelArgs: {},
      identity,
      driver: f.driver,
      limiteLinhas: 2,
    });
    expect(r.ok).toBe(true);
    expect((r.data as { items: unknown[] }).items).toEqual([{ nome: "A" }, { nome: "B" }]);
    expect((r.data as { _truncado?: string })._truncado).toBeTruthy();
    expect(fechado).toBe(true);
  });

  it("sem usuário na identidade: recusa antes de abrir conexão", async () => {
    const f = driverFalso();
    const r = await executarOracle({
      tool: tool("PKG.X(:a)", [p("a")]),
      baseUrl: "oracle:",
      credential,
      modelArgs: { a: "1" },
      identity: { cod_empresa: "1" },
      driver: f.driver,
    });
    expect(r.ok).toBe(false);
    expect(f.passos).toEqual([]);
  });

  it("credencial incompleta e chamada inválida não chegam ao banco", async () => {
    const f = driverFalso();
    const semSenha = await executarOracle({
      tool: tool("PKG.X(:a)", [p("a")]),
      baseUrl: "oracle:",
      credential: { ...credential, secret: { connect_string: "h", user: "u" } },
      modelArgs: {},
      identity,
      driver: f.driver,
    });
    const invalida = await executarOracle({
      tool: tool("PKG.X(:a); drop table t", [p("a")]),
      baseUrl: "oracle:",
      credential,
      modelArgs: {},
      identity,
      driver: f.driver,
    });
    expect(semSenha.ok).toBe(false);
    expect(invalida.ok).toBe(false);
    expect(f.passos).toEqual([]);
  });

  it("prelúdio próprio da credencial substitui o padrão", async () => {
    const f = driverFalso();
    await executarOracle({
      tool: tool("PKG.X", []),
      baseUrl: "oracle:",
      credential: { ...credential, secret: { ...credential.secret, schema: "", sessao_sql: "begin usuario.seta_user(:usuario); painel.seta_painel(:painel); end;" } },
      modelArgs: {},
      identity,
      driver: f.driver,
    });
    expect(f.passos[0]?.binds).toEqual({ usuario: "JOAO", painel: "PC" });
  });
});

describe("desvio no executeTool", () => {
  it("destino Oracle sem credencial Oracle: erro explícito, sem fetch", async () => {
    const { executeTool } = await import("./executor");
    let chamou = false;
    const r = await executeTool({
      tool: tool("PKG.X(:a)", [p("a")]),
      baseUrl: "oracle:",
      credential: null,
      modelArgs: {},
      identity,
      fetchImpl: (async () => {
        chamou = true;
        return new Response("{}");
      }) as unknown as typeof fetch,
    });
    expect(r.ok).toBe(false);
    expect(chamou).toBe(false);
  });

  it("ferramenta HTTP com credencial Oracle: erro explícito, sem tentar PL/SQL", async () => {
    const { executeTool } = await import("./executor");
    const r = await executeTool({
      tool: { ...tool("/ferias/{matricula}", []), auth_type: "oauth2" },
      baseUrl: "https://ords.exemplo/api",
      credential,
      modelArgs: {},
      identity,
    });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r.data)).toContain("credencial");
  });
});
