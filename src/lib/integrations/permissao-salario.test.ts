import { describe, it, expect, beforeEach } from "vitest";
import { lerPermissoes, permissoesDoCadastro, limparCachePermissoesCadastro } from "./permissao-salario";

describe("lerPermissoes", () => {
  it("lê as três marcas do PKG_IA_SQL.permissoes", () => {
    expect(lerPermissoes({ cadastrado: "S", bloqueado: "N", ver_salario: "N" })).toEqual({ cadastrado: true, bloqueado: false, verSalario: false });
    expect(lerPermissoes({ cadastrado: "S", bloqueado: "S", ver_salario: "N" })).toEqual({ cadastrado: true, bloqueado: true, verSalario: false });
  });
  it("formato estranho = desconhecido (null), nunca 'liberado'", () => {
    expect(lerPermissoes(null)).toBeNull();
    expect(lerPermissoes({ erro: "x" })).toBeNull();
    expect(lerPermissoes({ cadastrado: "talvez", bloqueado: "N" })).toBeNull();
  });
  it("ver_salario ausente conta como NÃO", () => {
    expect(lerPermissoes({ cadastrado: "S", bloqueado: "N" })?.verSalario).toBe(false);
  });
});

describe("permissoesDoCadastro", () => {
  beforeEach(() => limparCachePermissoesCadastro());
  it("falha de rede devolve null (o chamador esconde salário, não bloqueia)", async () => {
    const f = (async () => { throw new Error("rede"); }) as unknown as typeof fetch;
    expect(await permissoesDoCadastro("https://x/ords/api", null, "fulano", f)).toBeNull();
  });
  it("monta a URL com p_usuario e lê a resposta", async () => {
    let chamada = "";
    const f = (async (u: string) => { chamada = u; return new Response(JSON.stringify({ cadastrado: "S", bloqueado: "N", ver_salario: "S" })); }) as unknown as typeof fetch;
    expect(await permissoesDoCadastro("https://x/ords/api/", null, "lmsouza9", f)).toEqual({ cadastrado: true, bloqueado: false, verSalario: true });
    expect(chamada).toBe("https://x/ords/api/chatbot/consultas/v1/sql_permissoes?p_usuario=lmsouza9");
  });
});
