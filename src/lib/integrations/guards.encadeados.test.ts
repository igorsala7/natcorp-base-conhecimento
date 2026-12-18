import { describe, it, expect } from "vitest";
import { nomesDoGuard, runGuards } from "./guards";

const ctx = { baseUrl: "x", baseCode: "x", credential: null, identity: {}, modelArgs: {}, params: [], panelScope: "nenhum", excludeSelf: false, toolKey: "t", actionLabel: "t" } as never;

describe("guards encadeados (18/12)", () => {
  it("separa por + e por vírgula", () => {
    expect(nomesDoGuard("escopo_pessoa+confirmation_detalhada")).toEqual(["escopo_pessoa", "confirmation_detalhada"]);
    expect(nomesDoGuard(" a , b ")).toEqual(["a", "b"]);
    expect(nomesDoGuard(null)).toEqual([]);
  });
  it("já confirmado: os de confirmação não rodam", async () => {
    expect(await runGuards("confirmation_detalhada", ctx, { pularConfirmacao: true })).toEqual({ ok: true });
  });
  it("falha fechada continua valendo para o resto da cadeia", async () => {
    const r = await runGuards("guard_que_nao_existe+confirmation_detalhada", ctx, { pularConfirmacao: true });
    expect(r.ok).toBe(false);
  });
  it("sem guard, passa", async () => {
    expect(await runGuards("", ctx)).toEqual({ ok: true });
  });
});
