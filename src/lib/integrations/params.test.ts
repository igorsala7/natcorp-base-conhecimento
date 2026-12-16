import { describe, it, expect } from "vitest";
import { identityFromTrack, baseDoCliente, buildModelSchema, resolveParams, mensagemParametroAusente } from "./params";
import type { ToolParam } from "./tools";

describe("identityFromTrack", () => {
  it("mapeia p_* para os campos de identidade do motor", () => {
    const id = identityFromTrack({
      p_base: "ACME",
      p_usuario: "u1",
      p_empresa: "77",
      p_matricula: "12345",
      p_perfil: "gestor",
      p_portal: "rh",
    });
    expect(id).toEqual({
      usuario: "u1",
      cod_empresa: "77", // p_empresa → cod_empresa
      matricula: "12345",
      perfil: "gestor",
      portal: "rh",
      base: "ACME", // p_base → base (campo de identidade p/ a tool receber o cliente do token)
    });
  });

  it("deixa campos ausentes como undefined", () => {
    const id = identityFromTrack({ p_usuario: "só-esse" });
    expect(id.usuario).toBe("só-esse");
    expect(id.matricula).toBeUndefined();
  });
});

describe("baseDoCliente (homologação manda <OWNER>-DEV)", () => {
  it("tira o sufixo -DEV para as APIs do cliente e deixa o resto como veio", () => {
    expect(baseDoCliente("INCOR-DEV")).toBe("INCOR");
    expect(baseDoCliente("incor-dev")).toBe("incor");
    expect(baseDoCliente("NATCORP")).toBe("NATCORP");
    expect(baseDoCliente("DEVOLUCAO")).toBe("DEVOLUCAO");
    expect(baseDoCliente(undefined)).toBeUndefined();
  });
  it("a identidade do motor leva o owner, não o código da base -dev", () => {
    expect(identityFromTrack({ p_base: "STEFANINI-DEV" }).base).toBe("STEFANINI");
  });
});

describe("buildModelSchema + resolveParams (fim a fim, sem HTTP)", () => {
  const params: ToolParam[] = [
    { nome: "cod_empresa", descricao: "", tipo: "string", origem: "identidade", obrigatorio: true, local: "query", campoIdentidade: "cod_empresa" },
    { nome: "competencia", descricao: "Mês", tipo: "date", origem: "modelo", obrigatorio: true, local: "query", mascara: "MM/yyyy" },
    { nome: "tipo", descricao: "", tipo: "enum", origem: "fixo", obrigatorio: false, local: "query", valorFixo: "proventos" },
  ];

  it("expõe ao modelo só o parâmetro origem=modelo", () => {
    expect(Object.keys(buildModelSchema(params).shape)).toEqual(["competencia"]);
  });

  it("resolve identidade + fixo + máscara na competência", () => {
    const identity = identityFromTrack({ p_empresa: "77" });
    const b = resolveParams(params, { competencia: "2026-08-01" }, identity);
    expect(b.query).toEqual({ cod_empresa: "77", competencia: "08/2026", tipo: "proventos" });
  });
});

describe("resolveParams — origem 'pessoa' (matrícula-alvo por painel)", () => {
  const params: ToolParam[] = [
    { nome: "matricula", descricao: "", tipo: "string", origem: "pessoa", obrigatorio: true, local: "query", campoIdentidade: "matricula" },
  ];
  it("usa a matrícula-ALVO do modelo quando informada (ex.: Operador consultando outro)", () => {
    const identity = identityFromTrack({ p_matricula: "123" });
    expect(resolveParams(params, { matricula: "999" }, identity).query).toEqual({ matricula: "999" });
  });
  it("cai para a matrícula do PRÓPRIO usuário quando o modelo não informa", () => {
    const identity = identityFromTrack({ p_matricula: "123" });
    expect(resolveParams(params, {}, identity).query).toEqual({ matricula: "123" });
    expect(resolveParams(params, { matricula: "" }, identity).query).toEqual({ matricula: "123" });
  });
  it("expõe o parâmetro 'pessoa' no schema do modelo (opcional)", () => {
    const schema = buildModelSchema(params);
    expect(schema.safeParse({}).success).toBe(true); // opcional
    expect(schema.safeParse({ matricula: "999" }).success).toBe(true);
  });
  it("BATCHING: matrícula-alvo que é param de loop-values vira LISTA no schema", () => {
    const schema = buildModelSchema(params, { unit: "values", param: "matricula", max: 20 });
    // aceita uma LISTA de matrículas (o servidor consulta cada uma e junta)…
    expect(schema.safeParse({ matricula: ["345", "5577", "32409"] }).success).toBe(true);
    // …e continua opcional (vazio = o próprio usuário, resolvido no servidor).
    expect(schema.safeParse({}).success).toBe(true);
    // string solta não bate o schema de lista (a IA é levada a mandar array).
    expect(schema.safeParse({ matricula: "345" }).success).toBe(false);
  });
});

describe("resolveParams — P_BASE e P_PAINEL sempre em MAIÚSCULO", () => {
  const params: ToolParam[] = [
    { nome: "p_base", descricao: "", tipo: "string", origem: "identidade", obrigatorio: true, local: "query", campoIdentidade: "base" },
    { nome: "p_painel", descricao: "", tipo: "string", origem: "identidade", obrigatorio: true, local: "query", campoIdentidade: "portal" },
    { nome: "p_empresa", descricao: "", tipo: "string", origem: "modelo", obrigatorio: false, local: "query" },
  ];
  it("força maiúsculo em p_base/p_painel; não altera os demais", () => {
    const identity = identityFromTrack({ p_base: "natcorp", p_portal: "po" });
    const b = resolveParams(params, { p_empresa: "abc700" }, identity);
    expect(b.query.p_base).toBe("NATCORP");
    expect(b.query.p_painel).toBe("PO");
    expect(b.query.p_empresa).toBe("abc700");
  });
});

describe("buildModelSchema — loop BATCH (API aceita lista por vírgula)", () => {
  const params: ToolParam[] = [
    { nome: "p_matricula", descricao: "Matrículas", tipo: "string", origem: "modelo", obrigatorio: false, local: "query" },
    { nome: "p_empresa", descricao: "Empresa", tipo: "string", origem: "modelo", obrigatorio: false, local: "query" },
  ];
  it("o parâmetro do batch vira LISTA; os demais seguem normais", () => {
    const schema = buildModelSchema(params, { unit: "batch", param: "p_matricula", max: 20 });
    expect(schema.safeParse({ p_matricula: ["123", "344", "502"] }).success).toBe(true);
    expect(schema.safeParse({ p_matricula: "123" }).success).toBe(false); // leva a IA a mandar a lista
    expect(schema.safeParse({ p_empresa: "700" }).success).toBe(true); // outro param segue string
  });
});

describe("mensagemParametroAusente", () => {
  const p = (extra: Partial<ToolParam>): ToolParam => ({
    nome: "key",
    descricao: "",
    tipo: "string",
    origem: "modelo",
    obrigatorio: true,
    local: "query",
    ...extra,
  } as ToolParam);

  it("credencial: nomeia o CAMPO e a tela — o nome do parâmetro não basta", () => {
    // Caso real: `key` vem de `session_key`. Sem o campo na mensagem, achar a
    // causa exigia abrir o cadastro da tool para descobrir a origem.
    const m = mensagemParametroAusente(p({ origem: "credencial", campoCredencial: "session_key" }));
    expect(m).toContain("key");
    expect(m).toContain("session_key");
    expect(m).toMatch(/credencial/i);
    expect(m).toMatch(/Bases \/ Clientes/);
  });

  it("identidade: aponta o token de rastreio, não a credencial", () => {
    const m = mensagemParametroAusente(p({ nome: "empresa", origem: "identidade", campoIdentidade: "cod_empresa" }));
    expect(m).toContain("cod_empresa");
    expect(m).toMatch(/token de rastreio/);
    expect(m).not.toMatch(/credencial/i);
  });

  it("fixo aponta o cadastro da ferramenta", () => {
    expect(mensagemParametroAusente(p({ origem: "fixo" }))).toMatch(/cadastro da ferramenta/);
  });

  it("pessoa explica as DUAS vias que falharam", () => {
    const m = mensagemParametroAusente(p({ origem: "pessoa" }));
    expect(m).toMatch(/matrícula-alvo/);
    expect(m).toMatch(/token de rastreio/);
  });

  it("modelo: diz que o pedido não trouxe", () => {
    expect(mensagemParametroAusente(p({ origem: "modelo" }))).toMatch(/não informou/);
  });

  it("campo da origem não cadastrado não vira 'undefined' na tela", () => {
    // Ferramenta mal cadastrada: dizer `campo "undefined"` mandaria a pessoa
    // procurar um campo com esse nome.
    const m = mensagemParametroAusente(p({ origem: "credencial" }));
    expect(m).not.toContain("undefined");
    expect(m).toMatch(/não definido na ferramenta/);
  });
});

import { mensagemEmpresaSemMatricula } from "./params";
describe("mensagemEmpresaSemMatricula (QA 16/12, turno 6)", () => {
  const P = [
    { nome: "empresa", origem: "pessoa", campoIdentidade: "cod_empresa", local: "query" },
    { nome: "matricula", origem: "pessoa", local: "query" },
  ] as never;
  const EU = { cod_empresa: "1", matricula: "90001" };
  it("empresa de outro sem matrícula é recusada", () => {
    expect(mensagemEmpresaSemMatricula(P, { empresa: "43" }, EU)).toMatch(/não lista a empresa/);
  });
  it("com matrícula, ou a própria empresa, segue", () => {
    expect(mensagemEmpresaSemMatricula(P, { empresa: "43", matricula: ["10"] }, EU)).toBeNull();
    expect(mensagemEmpresaSemMatricula(P, { empresa: "1" }, EU)).toBeNull();
    expect(mensagemEmpresaSemMatricula(P, {}, EU)).toBeNull();
    expect(mensagemEmpresaSemMatricula(P, { empresa: "43" }, { cod_empresa: "1" })).toBeNull();
  });
});
