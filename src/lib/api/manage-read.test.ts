import { describe, it, expect } from "vitest";
import { lerPaginacao, intervalo, pagina, resumoCredencial, ehUuid, LIMITE_MAX } from "./manage-read";

const u = (q: string) => new URL(`https://x/api?${q}`);

describe("lerPaginacao", () => {
  it("padrão 50/0 e teto de 200", () => {
    expect(lerPaginacao(u(""))).toEqual({ limit: 50, offset: 0 });
    expect(lerPaginacao(u("limit=5000&offset=10"))).toEqual({ limit: LIMITE_MAX, offset: 10 });
  });
  it("valor inválido ou negativo vira o padrão", () => {
    expect(lerPaginacao(u("limit=abc&offset=-3"))).toEqual({ limit: 50, offset: 0 });
  });
  it("intervalo inclusivo do PostgREST", () => {
    expect(intervalo({ limit: 50, offset: 100 })).toEqual([100, 149]);
  });
  it("total ausente cai para o tamanho da página", () => {
    expect(pagina([1, 2], null, { limit: 50, offset: 0 }).total).toBe(2);
  });
});

describe("ehUuid", () => {
  it("aceita uuid e recusa código de base", () => {
    expect(ehUuid("b9e0afcc-8f91-4a44-b306-b01306dad331")).toBe(true);
    expect(ehUuid("natcorp-dev")).toBe(false);
    expect(ehUuid(null)).toBe(false);
  });
});

describe("resumoCredencial", () => {
  const cred = { id: "c1", name: "ORDS", auth_type: "oauth2", active: true, provider: null, is_global: false };

  it("nunca devolve o valor do segredo, só a configuração e tem_segredo", () => {
    const blob = JSON.stringify({ client_id: "abc", client_secret: "SEGREDO-NAO-PODE-SAIR", token_url: "https://t/oauth" });
    const r = resumoCredencial(cred, blob);
    expect(JSON.stringify(r)).not.toContain("SEGREDO-NAO-PODE-SAIR");
    expect(r.tem_segredo).toBe(true);
    expect(r.config.token_url).toBe("https://t/oauth");
  });

  it("campo desconhecido no blob conta como segredo e não sai", () => {
    const r = resumoCredencial({ ...cred, auth_type: "bearer" }, JSON.stringify({ campo_estranho: "XYZ-123" }));
    expect(JSON.stringify(r)).not.toContain("XYZ-123");
    expect(r.tem_segredo).toBe(true);
  });

  it("blob ilegível: existe algo, nada é exposto", () => {
    const r = resumoCredencial(cred, "{quebrado");
    expect(r).toMatchObject({ tem_segredo: true, config: {} });
  });

  it("sem segredo gravado", () => {
    expect(resumoCredencial(cred, null)).toMatchObject({ tem_segredo: false, config: {} });
  });
});
