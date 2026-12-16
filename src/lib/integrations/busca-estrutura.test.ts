/**
 * NOME → CÓDIGO NAS FERRAMENTAS DE ESTRUTURA (QA 15/12/2026, turno N1).
 *
 * `termo=Stefanini` filtrava só colunas com "nome" no título, e o ORDS mandava
 * o nome ABREVIADO ("SCALA") para a empresa 27. Desde 15/12 o ORDS manda também
 * `razao_social` e aceita `nome`/`cidade` como filtro no servidor.
 */
import { describe, it, expect } from "vitest";
import { filtrarPorTermo, buscaNoServidor } from "./tool-cache";

const empresas = {
  items: [
    { cod_empresa: 1, nome_empresa: "STEFANINI", razao_social: "STEFANINI CONSULTORIA E ASSESSORIA EM INFORMATICA S.A." },
    { cod_empresa: 27, nome_empresa: "SCALA", nome_abreviado: "SCALA", razao_social: "STEFANINI DATA E ANALYTICS S.A." },
    { cod_empresa: 43, nome_empresa: "W3HAUS", razao_social: "W3HAUS PROPAGANDA LTDA" },
  ],
};

describe("filtrarPorTermo lê a razão social e casa por partes", () => {
  it("'Stefanini Data e Analytics' acha a 27 (que aparecia só como SCALA)", () => {
    const r = filtrarPorTermo(empresas, "Stefanini Data e Analytics") as { items: { cod_empresa: number }[] };
    expect(r.items.map((i) => i.cod_empresa)).toEqual([27]);
  });
  it("'data analytics' (sem o 'e') acha a 27 — todas as palavras, em qualquer ordem", () => {
    const r = filtrarPorTermo(empresas, "analytics data") as { items: { cod_empresa: number }[] };
    expect(r.items.map((i) => i.cod_empresa)).toEqual([27]);
  });
  it("filial por cidade", () => {
    const filiais = { items: [{ cod_empresa: 20, cod_filial: 1, nome_filial: "MATRIZ", cidade_filial: "CAMPINA GRANDE" }, { cod_empresa: 20, cod_filial: 2, nome_filial: "SP", cidade_filial: "SAO PAULO" }] };
    const r = filtrarPorTermo(filiais, "Campina Grande") as { items: { cod_filial: number }[] };
    expect(r.items.map((i) => i.cod_filial)).toEqual([1]);
  });
  it("sem casamento, devolve a lista e AVISA (antes devolvia em silêncio)", () => {
    const r = filtrarPorTermo(empresas, "orbitall") as { items: unknown[]; _termo_sem_casamento?: string };
    expect(r.items.length).toBe(3);
    expect(r._termo_sem_casamento).toMatch(/orbitall/);
  });
});

describe("buscaNoServidor: busca por nome/cidade não usa o cache", () => {
  it("nome ou cidade preenchidos → busca", () => {
    expect(buscaNoServidor({ nome: "orbitall" })).toBe(true);
    expect(buscaNoServidor({ cidade: "campina grande" })).toBe(true);
  });
  it("lista completa ou só código → pode usar cache", () => {
    expect(buscaNoServidor({})).toBe(false);
    expect(buscaNoServidor({ empresa: "20", nome: " " })).toBe(false);
  });
});

describe("revisão 2: refino depois da busca no servidor não avisa 'lista completa'", () => {
  it("com avisar=false, sem casamento devolve a lista como veio e sem aviso", () => {
    const r = filtrarPorTermo(empresas, "orbitall", { avisar: false }) as { items: unknown[]; _termo_sem_casamento?: string };
    expect(r.items.length).toBe(3);
    expect(r._termo_sem_casamento).toBeUndefined();
  });
});
