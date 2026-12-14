import { describe, it, expect } from "vitest";
import {
  erroDeCodigoDuplicado,
  erroDeGravacaoCredencial,
  prepararSegredo,
  mesclarSegredo,
  validarCredencial,
  baseUpdateSchema,
} from "./base-rules";

describe("erroDeCodigoDuplicado", () => {
  it("separa o duplicado normalizado do duplicado cru", () => {
    expect(erroDeCodigoDuplicado({ code: "23505", message: "ai_bases_base_code_normalizado_key" })).toMatch(/maiúscula/);
    // nome atual do índice (o teste do navegador de 14/12 pegou a mensagem crua)
    expect(
      erroDeCodigoDuplicado({
        code: "23505",
        message: 'duplicate key value violates unique constraint "ai_bases_codigo_normalizado_key"',
      }),
    ).toMatch(/maiúscula/);
    expect(erroDeCodigoDuplicado({ code: "23505", message: "ai_bases_base_code_key" })).toBe("Já existe uma base com esse código.");
  });
  it("não rotula outra restrição nem outro erro", () => {
    expect(erroDeCodigoDuplicado({ code: "23505", message: "outra_constraint" })).toBeNull();
    expect(erroDeCodigoDuplicado({ code: "23503", message: "base_code" })).toBeNull();
    expect(erroDeCodigoDuplicado(null)).toBeNull();
  });
});

describe("baseUpdateSchema", () => {
  it("mantém widget_paineis ausente como ausente (vira 'todos' no núcleo), não lista vazia", () => {
    const v = baseUpdateSchema.parse({
      id: "11111111-1111-4111-8111-111111111111",
      active: true,
      base_code: "natcorp",
      name: "Natcorp",
    });
    expect(v.widget_paineis).toBeUndefined();
    expect(v.space_ids).toEqual([]);
  });
});

describe("prepararSegredo", () => {
  it("tira vazios e campos meta do blob", () => {
    const r = prepararSegredo({ provider: " Microsoft ", is_global: "1", client_id: " abc ", vazio: "  " }, "oauth2_user");
    expect(r.provider).toBe("microsoft");
    expect(r.isGlobal).toBe(true);
    expect(r.secret).not.toHaveProperty("provider");
    expect(r.secret).not.toHaveProperty("vazio");
    expect(r.secret.client_id).toBe("abc");
  });
});

describe("mesclarSegredo", () => {
  it("campo em branco mantém o gravado; preenchido substitui", () => {
    const r = mesclarSegredo({ scope: "novo" }, JSON.stringify({ scope: "velho", client_secret: "s3" }));
    expect(r).toEqual({ scope: "novo", client_secret: "s3" });
  });
  it("blob corrompido não aborta", () => {
    expect(mesclarSegredo({ a: "1" }, "{nao-json")).toEqual({ a: "1" });
  });
});

describe("validarCredencial", () => {
  const base = { siteUrl: "https://www.natcorpbr.com.br", nova: false } as const;

  it("credencial nova sem segredo não passa", () => {
    expect(validarCredencial({ ...base, nova: true, authType: "bearer", provider: null, secret: {} })).toMatch(/Preencha/);
  });
  it("'none' nova passa sem segredo", () => {
    expect(validarCredencial({ ...base, nova: true, authType: "none", provider: null, secret: {} })).toBeNull();
  });
  it("oauth2_user exige provedor conhecido", () => {
    expect(validarCredencial({ ...base, authType: "oauth2_user", provider: "okta", secret: {} })).toMatch(/provedor/);
  });
  it("recusa URL do token apontada para o próprio callback", () => {
    const e = validarCredencial({
      ...base,
      authType: "oauth2_user",
      provider: "microsoft",
      secret: { token_url: "https://www.natcorpbr.com.br/natcorp/ia/api/connect/callback" },
    });
    expect(e).toMatch(/PROVEDOR/);
  });
});

describe("erroDeGravacaoCredencial", () => {
  it("distingue global repetida de nome repetido", () => {
    expect(erroDeGravacaoCredencial({ code: "23505", message: "x" }, true)).toMatch(/todas as bases/);
    expect(erroDeGravacaoCredencial({ code: "23505", message: "nome" }, false)).toMatch(/nome/);
    expect(erroDeGravacaoCredencial({ code: "42P01", message: "boom" }, false)).toBe("Falha ao salvar: boom");
  });
});
