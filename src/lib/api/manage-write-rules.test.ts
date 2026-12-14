import { describe, it, expect } from "vitest";
import { lerAtor, ehDryRun, camposAlterados, previa, normalizarPersona, hashCorpo, mensagemZod } from "./manage-write-rules";

describe("lerAtor", () => {
  it("exige o cabeçalho, com trim e teto de 200", () => {
    expect(lerAtor(new Headers({ "X-Natcorp-Ator": "  igor@natcorp " }))).toBe("igor@natcorp");
    expect(lerAtor(new Headers())).toBeNull();
    expect(lerAtor(new Headers({ "X-Natcorp-Ator": "   " }))).toBeNull();
    expect(lerAtor(new Headers({ "X-Natcorp-Ator": "x".repeat(201) }))).toBeNull();
  });
});

describe("ehDryRun", () => {
  it("aceita 1 e true, nada mais", () => {
    expect(ehDryRun(new URL("https://x/a?dry_run=1"))).toBe(true);
    expect(ehDryRun(new URL("https://x/a?dry_run=TRUE"))).toBe(true);
    expect(ehDryRun(new URL("https://x/a?dry_run=0"))).toBe(false);
    expect(ehDryRun(new URL("https://x/a"))).toBe(false);
  });
});

describe("camposAlterados e previa", () => {
  it("compara objetos aninhados por valor e ordena", () => {
    const antes = { name: "A", config: { title: "x" }, active: true };
    const depois = { name: "A", config: { title: "y" }, active: false };
    expect(camposAlterados(antes, depois)).toEqual(["active", "config"]);
  });
  it("ordem das chaves não conta como alteração", () => {
    expect(camposAlterados({ p: [{ a: 1, b: 2 }] }, { p: [{ b: 2, a: 1 }] })).toEqual([]);
    expect(camposAlterados({ p: [1, 2] }, { p: [2, 1] })).toEqual(["p"]);
  });
  it("criação lista os campos de depois; exclusão, os de antes", () => {
    expect(camposAlterados(null, { a: 1 })).toEqual(["a"]);
    expect(camposAlterados({ b: 1 }, null)).toEqual(["b"]);
  });
  it("previa tem o formato fixo do contrato", () => {
    const p = previa("alterar", "chatbot", { a: 1 }, { a: 2 }, ["efeito"]);
    expect(Object.keys(p).sort()).toEqual(["acao", "antes", "campos_alterados", "depois", "dry_run", "efeitos", "recurso"]);
    expect(p).toMatchObject({ dry_run: true, campos_alterados: ["a"], efeitos: ["efeito"] });
  });
});

describe("normalizarPersona", () => {
  it("mesma regra do admin: trim, 2.000, vazio = null", () => {
    expect(normalizarPersona("  oi  ")).toBe("oi");
    expect(normalizarPersona("   ")).toBeNull();
    expect(normalizarPersona(null)).toBeNull();
    expect(normalizarPersona("x".repeat(2500))).toHaveLength(2000);
  });
});

describe("hashCorpo", () => {
  it("muda com método, caminho ou corpo", () => {
    const h = hashCorpo("POST", "/a", "{}");
    expect(hashCorpo("post", "/a", "{}")).toBe(h);
    expect(hashCorpo("PATCH", "/a", "{}")).not.toBe(h);
    expect(hashCorpo("POST", "/b", "{}")).not.toBe(h);
    expect(hashCorpo("POST", "/a", '{"x":1}')).not.toBe(h);
  });
});

describe("mensagemZod", () => {
  it("prefixa o campo", () => {
    expect(mensagemZod([{ path: ["config", "title"], message: "Muito longo" }])).toBe("config.title: Muito longo");
    expect(mensagemZod([])).toBe("Dados inválidos.");
  });
});
