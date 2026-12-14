import { describe, it, expect } from "vitest";
import { toolSchema, montarLinhaTool, linhasAcessoPorBase, linhasModulos, linhasDesempate, aplicarRegrasOracle } from "./tool-rules";

const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const B1 = "33333333-3333-4333-8333-333333333333";

function tool(extra: Record<string, unknown> = {}) {
  return toolSchema.parse({
    key: "ferias_saldo",
    name: "Saldo de férias",
    description: "Consulta o saldo de férias do colaborador.",
    method: "GET",
    auth_type: "oauth2",
    ...extra,
  });
}

describe("toolSchema", () => {
  it("recusa chave com maiúscula ou hífen", () => {
    expect(toolSchema.safeParse({ ...tool(), key: "Ferias-saldo" }).success).toBe(false);
  });
  it("preserva rawPath dos parâmetros (o Zod removia e quebrava o path composto)", () => {
    const t = tool({ params: [{ nome: "agrup", tipo: "enum", origem: "modelo", local: "path", rawPath: true }] });
    expect(t.params[0]!.rawPath).toBe(true);
  });
});

describe("auth_type", () => {
  it("aceita oauth2_user (CHECK do banco; ferramentas ms_*)", () => {
    expect(toolSchema.safeParse({ ...tool(), auth_type: "oauth2_user" }).success).toBe(true);
  });
});

describe("panel_scope", () => {
  it("preserva PCAND (o Zod descartava e o candidato perdia o acesso ao salvar)", () => {
    const t = tool({ panel_scope: { PO: "todos", PG: "equipe", PC: "nenhum", PCAND: "proprios" } });
    expect(t.panel_scope).toEqual({ PO: "todos", PG: "equipe", PC: "nenhum", PCAND: "proprios" });
    expect(montarLinhaTool(t, "agora").panel_scope).toMatchObject({ PCAND: "proprios" });
  });
});

describe("montarLinhaTool", () => {
  it("só guarda URL e credencial externas quando o endpoint é externo", () => {
    const base = montarLinhaTool(tool({ external_url: "https://x.com", credential_id: T1 }), "agora");
    expect(base.external_url).toBeNull();
    expect(base.credential_id).toBeNull();
    const ext = montarLinhaTool(tool({ endpoint_kind: "external", external_url: " https://x.com ", credential_id: T1 }), "agora");
    expect(ext.external_url).toBe("https://x.com");
    expect(ext.credential_id).toBe(T1);
  });
  it("normaliza vazios: hint nulo, search_terms string vazia", () => {
    const l = montarLinhaTool(tool({ response_hint: "  ", search_terms: null }), "agora");
    expect(l.response_hint).toBeNull();
    expect(l.search_terms).toBe("");
  });
});

describe("linhas derivadas", () => {
  it("acesso por base: última vence e allowlists sem repetição", () => {
    const l = linhasAcessoPorBase(T1, [
      { id: B1, portais: ["PO"], empresas: [], perfis: [] },
      { id: B1, portais: ["PG", "PG"], empresas: ["1"], perfis: [] },
    ]);
    expect(l).toEqual([{ base_id: B1, tool_id: T1, enabled: true, portais: ["PG"], empresas: ["1"], perfis: [] }]);
  });
  it("módulos: dedup por módulo+submódulo, submódulo vazio vira null", () => {
    const l = linhasModulos(T1, [
      { modulo: "ferias", submodulo: " " },
      { modulo: "ferias", submodulo: null },
      { modulo: "ferias", submodulo: "saldo" },
    ]);
    expect(l).toEqual([
      { tool_id: T1, modulo: "ferias", submodulo: null },
      { tool_id: T1, modulo: "ferias", submodulo: "saldo" },
    ]);
  });
  it("desempate: nunca contra si mesma, dedup pela última", () => {
    const l = linhasDesempate(
      T1,
      [
        { tool_id: T1, modo: "sempre" },
        { tool_id: T2, modo: "empate", motivo: "a" },
        { tool_id: T2, modo: "sempre", motivo: " b " },
      ],
      "u1",
    );
    expect(l).toEqual([{ winner_tool_id: T1, loser_tool_id: T2, modo: "sempre", motivo: "b", created_by: "u1" }]);
  });
});

describe("aplicarRegrasOracle", () => {
  const ora = (extra: Record<string, unknown> = {}) =>
    tool({
      endpoint_kind: "oracle",
      auth_type: "oracle",
      path_template: "PKG_CHATBOT.PRC_X(:p_valor)",
      params: [{ nome: "p_valor", tipo: "string", origem: "modelo", local: "body" }],
      ...extra,
    });

  it("não mexe em ferramenta HTTP", () => {
    const t = tool();
    expect(aplicarRegrasOracle(t)).toEqual({ ok: true, tool: t });
  });

  it("consulta (GET) passa sem guard", () => {
    const r = aplicarRegrasOracle(ora());
    expect(r.ok && r.tool.guard).toBeFalsy();
  });

  it("gravação (POST) sem guard ganha a confirmação", () => {
    const r = aplicarRegrasOracle(ora({ method: "POST" }));
    expect(r.ok && r.tool.guard).toBe("confirmation");
  });

  it("gravação com guard que não confirma é recusada", () => {
    expect(aplicarRegrasOracle(ora({ method: "POST", guard: "escopo_painel" })).ok).toBe(false);
  });

  it("chamada inválida é recusada ao salvar", () => {
    expect(aplicarRegrasOracle(ora({ path_template: "PKG.X(:p_valor); commit" })).ok).toBe(false);
  });

  it("linha da tool Oracle não guarda URL nem credencial próprias", () => {
    const l = montarLinhaTool(ora({ external_url: "http://x", credential_id: T1 }), "2026-12-14T00:00:00Z");
    expect(l.endpoint_kind).toBe("oracle");
    expect(l.external_url).toBeNull();
    expect(l.credential_id).toBeNull();
  });
});
