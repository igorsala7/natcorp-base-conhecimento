import { describe, it, expect } from "vitest";
import { acoesLiberadas, lerAcessoTelas, FERRAMENTAS_DE_ACAO, FERRAMENTAS_DE_REQUISICAO } from "./abertura-acoes";

describe("lerAcessoTelas", () => {
  it("lê o S/N do req_acesso", () => {
    expect(lerAcessoTelas({ FERIAS: "S", ABONO: "N", ATESTADO: "s" })).toEqual({ FERIAS: true, ABONO: false, ATESTADO: true });
  });
  it("'?' (regra não apurada) é sem acesso", () => {
    expect(lerAcessoTelas({ FERIAS: "?", ABONO: "S", ATESTADO: "?" })).toEqual({ FERIAS: false, ABONO: true, ATESTADO: false });
  });
  it("fora do formato vira desconhecido", () => {
    expect(lerAcessoTelas(null)).toBeNull();
    expect(lerAcessoTelas({ erro: "chave inválida" })).toBeNull();
    expect(lerAcessoTelas("S")).toBeNull();
  });
});

describe("acoesLiberadas", () => {
  const tudo = new Set(FERRAMENTAS_DE_ACAO);
  const telasOk = { FERIAS: true, ABONO: true, ATESTADO: true };

  it("ferramenta no ar + programa liberado = atalho", () => {
    expect([...acoesLiberadas(tudo, telasOk)].sort()).toEqual(
      ["abonar_ponto", "abrir_chamado", "enviar_atestado", "meus_chamados", "pedir_ferias", "pedir_ferias_equipe"],
    );
  });

  it("sem o programa no menu, a requisição some — o chamado (sem trava de programa) fica", () => {
    const r = acoesLiberadas(tudo, { FERIAS: false, ABONO: true, ATESTADO: false });
    expect(r.has("pedir_ferias")).toBe(false);
    expect(r.has("enviar_atestado")).toBe(false);
    expect(r.has("abonar_ponto")).toBe(true);
    expect(r.has("abrir_chamado")).toBe(true);
  });

  it("Oracle sem resposta: nenhuma requisição é oferecida", () => {
    const r = acoesLiberadas(tudo, null);
    expect([...r].sort()).toEqual(["abrir_chamado", "meus_chamados"]);
  });

  it("programa liberado mas ferramenta fora do ar na base: nada", () => {
    expect(acoesLiberadas(new Set(), telasOk).size).toBe(0);
    expect(acoesLiberadas(new Set(["chamado_abrir"]), telasOk)).toEqual(new Set(["abrir_chamado"]));
  });

  it("as requisições são subconjunto das ações", () => {
    expect(FERRAMENTAS_DE_REQUISICAO.every((t) => FERRAMENTAS_DE_ACAO.includes(t))).toBe(true);
  });
});
