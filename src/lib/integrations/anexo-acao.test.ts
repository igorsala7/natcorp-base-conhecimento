import { describe, it, expect } from "vitest";
import { lerAnexoDoCampo, ANEXO_MAX_BYTES, erroDeNegocio } from "./anexo-acao";

const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF").toString("base64");
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString("base64");

describe("lerAnexoDoCampo", () => {
  it("aceita PDF e PNG conferindo os primeiros bytes", () => {
    expect(lerAnexoDoCampo({ nome: "a.pdf", mime: "application/pdf", base64: pdf }).ok).toBe(true);
    expect(lerAnexoDoCampo({ nome: "a.png", mime: "image/png", base64: png }).ok).toBe(true);
  });
  it("recusa tipo fora da lista e conteúdo que não bate com o tipo", () => {
    expect(lerAnexoDoCampo({ nome: "a.exe", mime: "application/x-msdownload", base64: pdf })).toEqual({ ok: false, erro: expect.stringContaining("PDF") });
    expect(lerAnexoDoCampo({ nome: "a.pdf", mime: "application/pdf", base64: png })).toEqual({ ok: false, erro: expect.stringContaining("não corresponde") });
  });
  it("recusa acima do limite e base64 inválido", () => {
    const grande = "JVBERi0" + "A".repeat(Math.ceil((ANEXO_MAX_BYTES * 4) / 3) + 8);
    expect(lerAnexoDoCampo({ nome: "g.pdf", mime: "application/pdf", base64: grande }).ok).toBe(false);
    expect(lerAnexoDoCampo({ nome: "x.pdf", mime: "application/pdf", base64: "@@@" }).ok).toBe(false);
    expect(lerAnexoDoCampo("texto").ok).toBe(false);
  });
  it("limpa o nome do arquivo", () => {
    const r = lerAnexoDoCampo({ nome: "../../etc/pa:ss?.pdf", mime: "application/pdf", base64: pdf });
    expect(r.ok && r.anexo.nome).toBe(".._.._etc_pa_ss_.pdf");
  });
});

describe("erroDeNegocio", () => {
  it("lê os dois formatos de recusa e trata o resto como sucesso", () => {
    expect(erroDeNegocio({ erro: "Chamado concluído." })).toBe("Chamado concluído.");
    expect(erroDeNegocio({ ok: false, erros: ["Este pedido já foi enviado."] })).toBe("Este pedido já foi enviado.");
    expect(erroDeNegocio({ ok: false, erros: [] })).toBe("A tela não aceitou o pedido.");
    expect(erroDeNegocio({ ok: true, gravou: true, numero: "57814" })).toBeNull();
    expect(erroDeNegocio([1, 2])).toBeNull();
  });
});
