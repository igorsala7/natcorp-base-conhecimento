import { describe, expect, it } from "vitest";
import { anotarFeriasEmDobro, hojeBrasilia, situacaoDobro } from "./ferias-dobro";

const HOJE = new Date(Date.UTC(2026, 11, 16));
const L = (fim: string, sit = "PENDENTE", saldo = 30) => ({
  DATA_FIM_PERIODO_AQUISITIVO: fim, SITUACAO_FERIAS: sit, SALDO_DE_DIAS: saldo,
});

describe("situacaoDobro", () => {
  it("concessivo vencido = dobro", () => {
    expect(situacaoDobro(L("10/03/2025"), HOJE)).toBe("SIM — concessivo terminou em 10/03/2026");
  });
  it("vence em até 60 dias = atenção", () => {
    expect(situacaoDobro(L("05/02/2026"), HOJE)).toBe("ATENÇÃO — concessivo termina em 05/02/2027");
  });
  it("dentro do prazo, gozado ou sem saldo = não", () => {
    expect(situacaoDobro(L("01/10/2026"), HOJE)).toBe("NÃO");
    expect(situacaoDobro(L("10/03/2020", "GOZADO", 0), HOJE)).toBe("NÃO");
    expect(situacaoDobro(L("10/03/2020", "PARCIAL", 0), HOJE)).toBe("NÃO");
  });
  it("linha que não é de férias passa", () => {
    expect(situacaoDobro({ nome: "x" }, HOJE)).toBeNull();
  });
});

describe("anotarFeriasEmDobro", () => {
  it("anota as linhas e põe o resumo no envelope", () => {
    const r = anotarFeriasEmDobro({ items: [L("10/03/2025"), L("01/10/2026")] }, HOJE) as unknown as { items: { EM_DOBRO: string }[]; _alerta_ferias: string };
    expect(r.items[0]?.EM_DOBRO).toMatch(/^SIM/);
    expect(r.items[1]?.EM_DOBRO).toBe("NÃO");
    expect(r._alerta_ferias).toMatch(/1 período/);
  });
  it("resultado de outra ferramenta volta idêntico", () => {
    const d = { items: [{ nome: "a" }] };
    expect(anotarFeriasEmDobro(d, HOJE)).toBe(d);
  });
});

describe("data civil (revisão 16/12)", () => {
  it("no último dia do concessivo ainda NÃO é dobro, a qualquer hora", () => {
    const hoje = hojeBrasilia(new Date("2026-12-15T12:00:00Z")); // 09h em Brasília
    expect(situacaoDobro(L("15/12/2025"), hoje)).toMatch(/^ATENÇÃO/);
    const noite = hojeBrasilia(new Date("2026-12-15T00:30:00Z")); // 21h30 do dia 14 em Brasília
    expect(fmtISO(noite)).toBe("2026-12-14");
  });
  it("no dia seguinte, é dobro", () => {
    expect(situacaoDobro(L("15/12/2025"), hojeBrasilia(new Date("2026-12-16T15:00:00Z")))).toMatch(/^SIM/);
  });
  it("29/02 vence em 28/02", () => {
    expect(situacaoDobro(L("29/02/2024"), hojeBrasilia(new Date("2026-12-16T15:00:00Z")))).toBe("SIM — concessivo terminou em 28/02/2025");
  });
});
function fmtISO(d: Date) { return d.toISOString().slice(0, 10); }
