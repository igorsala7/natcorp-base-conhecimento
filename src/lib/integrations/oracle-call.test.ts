import { describe, expect, it } from "vitest";
import {
  bindsDaSessao,
  bindsDoTexto,
  identidadeDaSessao,
  interpretarChamada,
  montarResultado,
  schemaValido,
  talvezJson,
} from "./oracle-call";

describe("interpretarChamada", () => {
  it("procedure: binds de parâmetro entram, os demais saem; cursor pelo nome", () => {
    const c = interpretarChamada("PKG_CHATBOT.PRC_X(:p_empresa, :P_MATRICULA, :cur_resultado)", ["p_empresa", "p_matricula"]);
    if ("erro" in c) throw new Error(c.erro);
    expect(c.plsql).toBe("begin PKG_CHATBOT.PRC_X(:p_empresa, :P_MATRICULA, :cur_resultado); end;");
    expect(c.entradas).toEqual(["p_empresa", "p_matricula"]);
    expect(c.saidas).toEqual([{ nome: "cur_resultado", cursor: true }]);
  });

  it("cursor só por cur_/cursor/_cur: :curriculo_json e :curso são texto", () => {
    const c = interpretarChamada("PKG.X(:curriculo_json, :curso, :cur_lista, :dados_cursor, :cursor)", []);
    if ("erro" in c) throw new Error(c.erro);
    expect(c.saidas.map((s) => s.cursor)).toEqual([false, false, true, true, true]);
  });

  it("função: o retorno é saída de texto", () => {
    const c = interpretarChamada(":retorno := natcorp.pkg_ai.fnct_gerar_csv_ir(p_mes => :p_mes)", ["p_mes"]);
    if ("erro" in c) throw new Error(c.erro);
    expect(c.saidas).toEqual([{ nome: "retorno", cursor: false }]);
    expect(c.entradas).toEqual(["p_mes"]);
  });

  it("aceita literais e números como argumento", () => {
    expect("erro" in interpretarChamada("PKG.X(:a, 'S', 10, -1)", ["a"])).toBe(false);
  });

  it.each([
    ["dois comandos", "PKG.X(:a); delete from t"],
    ["comentário", "PKG.X(:a) -- oi"],
    ["bloco", "begin PKG.X(:a) end"],
    ["SQL nos argumentos", "PKG.X((select senha from usuarios))"],
    ["vazio", "  "],
  ])("recusa %s", (_, t) => {
    expect("erro" in interpretarChamada(t, ["a"])).toBe(true);
  });

  it("ponto e vírgula dentro de literal não conta como segundo comando", () => {
    expect("erro" in interpretarChamada("PKG.X(:a, 'x;y')", ["a"])).toBe(false);
  });

  it("recusa retorno com nome de parâmetro de entrada", () => {
    expect("erro" in interpretarChamada(":a := PKG.F(:a)", ["a"])).toBe(true);
  });
});

describe("bindsDoTexto", () => {
  it("ignora := e literais", () => {
    expect(bindsDoTexto(":r := f(:a, ':naoebind', :A)")).toEqual(["r", "a"]);
  });
});

describe("sessão", () => {
  const ident = identidadeDaSessao({ usuario: "JOAO", cod_empresa: "1", matricula: "77", portal: "PG" });

  it("passa só os binds que o prelúdio usa", () => {
    expect(bindsDaSessao("begin usuario.seta_user(:usuario); end;", ident)).toEqual({ usuario: "JOAO" });
    expect(bindsDaSessao("begin painel.seta_painel(:painel, :empresa); end;", ident)).toEqual({ painel: "PG", empresa: "1" });
  });

  it("recusa quando falta o usuário, em vez de rodar seta_user(null)", () => {
    expect("erro" in bindsDaSessao("begin usuario.seta_user(:usuario); end;", {})).toBe(true);
  });

  it("schema: só identificador", () => {
    expect(schemaValido("natcorp")).toBe("NATCORP");
    expect(schemaValido("x; drop")).toBeNull();
    expect(schemaValido("")).toBeNull();
  });
});

describe("montarResultado", () => {
  it("uma saída JSON vira o próprio resultado", () => {
    expect(montarResultado([{ nome: "retorno", cursor: false }], { retorno: '{"a":1}' }, {})).toEqual({ a: 1 });
  });

  it("cursor: colunas em minúsculas, datas ISO e aviso de truncado", () => {
    const d = new Date(2026, 11, 1); // meia-noite LOCAL, como o driver entrega um DATE
    const r = montarResultado([{ nome: "cur", cursor: true }], {}, { cur: { linhas: [{ NOME: "A", ADMISSAO: d }], temMais: true } }) as Record<string, unknown>;
    expect(r.items).toEqual([{ nome: "A", admissao: "2026-12-01" }]);
    expect(r._truncado).toBeTruthy();
  });

  it("sem saída: confirma execução", () => {
    expect(montarResultado([], {}, {})).toEqual({ ok: true, mensagem: "Executado sem retorno." });
  });

  it("texto que não é JSON fica como está", () => {
    expect(talvezJson("{quebrado")).toBe("{quebrado");
  });
});
