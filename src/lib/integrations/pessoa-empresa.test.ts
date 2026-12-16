/**
 * EMPRESA + MATRÍCULA: o alvo de uma consulta sobre OUTRA pessoa é o PAR.
 *
 * QA 15/12/2026 (stefanini-dev, 35 empresas): Filipe é empresa 27, matrícula 47.
 * As 12 ferramentas de consulta de pessoa tinham `empresa` com origem
 * `identidade` e só a matrícula com origem `pessoa` — a NATI consultou 1/47
 * (empresa do USUÁRIO + matrícula do Filipe) três vezes: pessoa errada.
 *
 * O conserto põe a empresa também como escolha do modelo (origem `pessoa`,
 * campoIdentidade `cod_empresa`). Isso abre um buraco de segurança se o guard
 * continuar comparando só a matrícula: um gestor alcançaria alguém de OUTRA
 * empresa que tenha a mesma matrícula de um subordinado. Estes testes fecham os
 * dois lados.
 */
import { describe, it, expect } from "vitest";
import { z } from "zod";
import { buildModelSchema, resolveParams, alvoDaConsulta } from "./params";
import { runGuard } from "./guards";
import { invalidateOAuthToken } from "./oauth";
import type { RuntimeCredential } from "./executor";
import type { ToolParam } from "./tools";

const PARAMS: ToolParam[] = [
  { nome: "empresa", descricao: "", tipo: "string", origem: "pessoa", campoIdentidade: "cod_empresa", obrigatorio: true, local: "query" },
  { nome: "matricula", descricao: "", tipo: "string", origem: "pessoa", campoIdentidade: "matricula", obrigatorio: true, local: "query" },
];
const EU = { usuario: "U1", cod_empresa: "1", matricula: "56949", portal: "PO" };

describe("schema: empresa-alvo aparece para o modelo, com descrição de EMPRESA", () => {
  it("expõe `empresa` e não a descreve como matrícula", () => {
    const js = z.toJSONSchema(buildModelSchema(PARAMS)) as { properties: Record<string, { description?: string }> };
    expect(Object.keys(js.properties)).toEqual(["empresa", "matricula"]);
    const desc = js.properties.empresa!.description ?? "";
    expect(desc).toMatch(/EMPRESA/);
    expect(desc).not.toMatch(/^Matrícula do COLABORADOR/);
  });
});

describe("resolveParams: o par empresa+matrícula", () => {
  it("usa a empresa que o modelo informou (caso Filipe: 27/47)", () => {
    const b = resolveParams(PARAMS, { empresa: "27", matricula: "47" }, EU);
    expect(b.query).toEqual({ empresa: "27", matricula: "47" });
  });
  it("sem alvo nenhum, cai no PRÓPRIO usuário (par da identidade)", () => {
    const b = resolveParams(PARAMS, {}, EU);
    expect(b.query).toEqual({ empresa: "1", matricula: "56949" });
  });
  it("matrícula de OUTRA pessoa sem empresa NÃO herda a empresa do usuário — recusa", () => {
    expect(() => resolveParams(PARAMS, { matricula: "47" }, EU)).toThrow(/empresa/i);
  });
  it("a própria matrícula sem empresa continua sendo o próprio usuário", () => {
    const b = resolveParams(PARAMS, { matricula: "56949" }, EU);
    expect(b.query).toEqual({ empresa: "1", matricula: "56949" });
  });
});

describe("alvoDaConsulta: o que o guard confere é o que vai na requisição", () => {
  it("devolve o par resolvido", () => {
    expect(alvoDaConsulta(PARAMS, { empresa: "27", matricula: "47" }, EU)).toEqual({ empresa: "27", matricula: "47" });
    expect(alvoDaConsulta(PARAMS, {}, EU)).toEqual({ empresa: "1", matricula: "56949" });
  });
  it("cadastro antigo (empresa por identidade): a empresa é a do usuário", () => {
    const antigo: ToolParam[] = [{ ...PARAMS[0]!, origem: "identidade" }, PARAMS[1]!];
    expect(alvoDaConsulta(antigo, { empresa: "27", matricula: "47" }, EU)).toEqual({ empresa: "1", matricula: "47" });
  });
});

// ── Guards ────────────────────────────────────────────────────────────────
function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) } as unknown as Response;
}
const cred = (id: string): RuntimeCredential => ({
  id,
  auth_type: "oauth2",
  secret: { token_url: "https://erp.test/token", client_id: "c", client_secret: "s", session_key: "SK" },
});
/** Equipe do gestor: itens com cod_empresa + matrícula (formato real do ORDS). */
const equipe = (pares: [string, string][]) =>
  (async (url: string) => {
    if (url.includes("/token")) return jsonResponse(200, { access_token: "T", expires_in: 3600 });
    if (url.includes("colaboradores_resumo"))
      return jsonResponse(200, { items: pares.map(([e, m]) => ({ cod_empresa: e, matricula: m })) });
    return jsonResponse(404, {});
  }) as unknown as typeof fetch;

const GESTOR = { usuario: "G1", cod_empresa: "1", matricula: "100", portal: "PG" };

describe("escopo_pessoa confere EMPRESA + MATRÍCULA", () => {
  it("Gestor: subordinado 1/47 passa", async () => {
    invalidateOAuthToken("pe1");
    const r = await runGuard("escopo_pessoa", {
      baseUrl: "https://x", credential: cred("pe1"), identity: GESTOR, params: PARAMS,
      modelArgs: { empresa: "1", matricula: "47" }, fetchImpl: equipe([["1", "47"]]),
    });
    expect(r.ok).toBe(true);
  });
  it("Gestor: 27/47 NÃO passa só porque 1/47 é da equipe (o buraco)", async () => {
    invalidateOAuthToken("pe2");
    const r = await runGuard("escopo_pessoa", {
      baseUrl: "https://x", credential: cred("pe2"), identity: GESTOR, params: PARAMS,
      modelArgs: { empresa: "27", matricula: "47" }, fetchImpl: equipe([["1", "47"]]),
    });
    expect(r.ok).toBe(false);
  });
  it("Gestor multiempresa: subordinado 27/47 passa", async () => {
    invalidateOAuthToken("pe3");
    const r = await runGuard("escopo_pessoa", {
      baseUrl: "https://x", credential: cred("pe3"), identity: GESTOR, params: PARAMS,
      modelArgs: { empresa: "27", matricula: "47" }, fetchImpl: equipe([["27", "47"]]),
    });
    expect(r.ok).toBe(true);
  });
  it("Gestor: a PRÓPRIA matrícula em OUTRA empresa não é 'o próprio' — vai à equipe", async () => {
    invalidateOAuthToken("pe4");
    const r = await runGuard("escopo_pessoa", {
      baseUrl: "https://x", credential: cred("pe4"), identity: GESTOR, params: PARAMS,
      modelArgs: { empresa: "27", matricula: "100" }, fetchImpl: equipe([["1", "47"]]),
    });
    expect(r.ok).toBe(false);
  });
  it("Colaborador: mesma matrícula, outra empresa → nega", async () => {
    const r = await runGuard("escopo_pessoa", {
      baseUrl: "https://x", credential: null, identity: { ...GESTOR, portal: "PC" }, params: PARAMS,
      modelArgs: { empresa: "27", matricula: "100" },
    });
    expect(r.ok).toBe(false);
  });
  it("Operador: qualquer par passa", async () => {
    const r = await runGuard("escopo_pessoa", {
      baseUrl: "https://x", credential: null, identity: EU, params: PARAMS, modelArgs: { empresa: "27", matricula: "47" },
    });
    expect(r.ok).toBe(true);
  });
});

describe("escopo_painel (equipe) confere EMPRESA + MATRÍCULA", () => {
  it("27/47 não passa quando a equipe tem 1/47", async () => {
    invalidateOAuthToken("pp1");
    const r = await runGuard("escopo_painel", {
      baseUrl: "https://x", credential: cred("pp1"), identity: GESTOR, params: PARAMS, panelScope: "equipe",
      modelArgs: { empresa: "27", matricula: "47" }, fetchImpl: equipe([["1", "47"]]),
    });
    expect(r.ok).toBe(false);
  });
  it("1/47 passa quando a equipe tem 1/47", async () => {
    invalidateOAuthToken("pp2");
    const r = await runGuard("escopo_painel", {
      baseUrl: "https://x", credential: cred("pp2"), identity: GESTOR, params: PARAMS, panelScope: "equipe",
      modelArgs: { empresa: "1", matricula: "47" }, fetchImpl: equipe([["1", "47"]]),
    });
    expect(r.ok).toBe(true);
  });
  it("próprios: a própria matrícula em outra empresa é recusada", async () => {
    const r = await runGuard("escopo_painel", {
      baseUrl: "https://x", credential: null, identity: GESTOR, params: PARAMS, panelScope: "proprios",
      modelArgs: { empresa: "27", matricula: "100" },
    });
    expect(r.ok).toBe(false);
  });
});

describe("revisão de segurança: fechamentos adicionais", () => {
  it("matrícula com origem `modelo` (sem campoIdentidade) continua conferida pelo guard", async () => {
    const soModelo: ToolParam[] = [{ nome: "matricula", descricao: "", tipo: "string", origem: "modelo", obrigatorio: false, local: "query" }];
    const r = await runGuard("escopo_pessoa", {
      baseUrl: "https://x", credential: null, identity: { ...GESTOR, portal: "PC" }, params: soModelo,
      modelArgs: { matricula: "999" },
    });
    expect(r.ok).toBe(false);
  });
  it("token sem cod_empresa: empresa escolhida pelo modelo NÃO é tratada como 'o próprio'", async () => {
    const r = await runGuard("escopo_pessoa", {
      baseUrl: "https://x", credential: null, identity: { usuario: "U", matricula: "100", portal: "PC" }, params: PARAMS,
      modelArgs: { empresa: "27", matricula: "100" },
    });
    expect(r.ok).toBe(false);
  });
});
