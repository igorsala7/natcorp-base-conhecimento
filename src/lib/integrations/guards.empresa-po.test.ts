import { describe, expect, it, vi } from "vitest";

vi.mock("./oauth", () => ({ getOAuthToken: vi.fn(async () => "tok") }));

import { empresaLiberadaOperador, empresaNaLista, empresaPedidaPeloModelo } from "./guards";
import type { ToolParam } from "./tools";

const p = (nome: string, origem: ToolParam["origem"] = "modelo"): ToolParam =>
  ({ nome, tipo: "string", local: "query", origem, descricao: "", obrigatorio: false }) as ToolParam;

const ctxCom = (items: unknown[] | null, ok = true, usuario = "OP_RESTRITO") => {
  const fetchImpl = vi.fn(async () =>
    new Response(JSON.stringify(items === null ? {} : { items }), { status: ok ? 200 : 500 }),
  ) as unknown as typeof fetch;
  return {
    ctx: {
      baseUrl: "https://ords.exemplo/api",
      baseCode: "teste",
      credential: { id: `cred-${Math.random()}`, auth_type: "oauth2", secret: {} },
      identity: { usuario, portal: "PO" },
      modelArgs: {},
      fetchImpl,
    } as never,
    fetchImpl,
  };
};

describe("empresa-alvo do operador (17/12/2026)", () => {
  it("acha a empresa que o modelo pediu pelos nomes usuais e ignora identidade", () => {
    expect(empresaPedidaPeloModelo([p("emp"), p("matricula")], { emp: "27" })).toBe("27");
    expect(empresaPedidaPeloModelo([p("p_emp")], { p_emp: 3 })).toBe("3");
    expect(empresaPedidaPeloModelo([p("cod_empresa", "identidade")], { cod_empresa: "9" })).toBeNull();
    expect(empresaPedidaPeloModelo([p("empresa")], { empresa: "  " })).toBeNull();
    expect(empresaPedidaPeloModelo([p("termo")], { termo: "27" })).toBeNull();
  });

  it("compara código como número (027 = 27)", () => {
    expect(empresaNaLista("027", new Set(["27", "1"]))).toBe(true);
    expect(empresaNaLista("26", new Set(["27", "1"]))).toBe(false);
  });

  it("libera empresa da lista e recusa empresa fora dela", async () => {
    const { ctx } = ctxCom([{ cod_empresa: 1 }, { cod_empresa: 27 }]);
    expect((await empresaLiberadaOperador(ctx, "27")).ok).toBe(true);
    const r = await empresaLiberadaOperador(ctx, "26");
    expect(r.ok).toBe(false);
  });

  it("falha FECHADA quando a lista não vem", async () => {
    expect((await empresaLiberadaOperador(ctxCom(null).ctx, "1")).ok).toBe(false);
    expect((await empresaLiberadaOperador(ctxCom([], false).ctx, "1")).ok).toBe(false);
    expect((await empresaLiberadaOperador(ctxCom([{ cod_empresa: 1 }], true, "").ctx, "1")).ok).toBe(false);
  });

  it("guarda a lista em cache por usuário (uma chamada só)", async () => {
    const { ctx, fetchImpl } = ctxCom([{ cod_empresa: 1 }]);
    await empresaLiberadaOperador(ctx, "1");
    await empresaLiberadaOperador(ctx, "1");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
