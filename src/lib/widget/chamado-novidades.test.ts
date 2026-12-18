import { describe, it, expect } from "vitest";
import { lerNovidades } from "./chamado-novidades";

describe("lerNovidades", () => {
  it("lê o total e os chamados com retorno novo", () => {
    expect(lerNovidades({ total: 3, chamados: [{ num_chamado: 28, assunto: "Férias", novos: 2 }, { num_chamado: 29, assunto: "x", novos: 1 }] }))
      .toEqual({ total: 3, chamados: [{ num_chamado: 28, assunto: "Férias", novos: 2 }, { num_chamado: 29, assunto: "x", novos: 1 }] });
  });
  it("zero, formato estranho ou erro viram nada novo", () => {
    expect(lerNovidades({ total: 0, chamados: [] }).total).toBe(0);
    expect(lerNovidades({ erro: "x" }).total).toBe(0);
    expect(lerNovidades(null).total).toBe(0);
  });
});
