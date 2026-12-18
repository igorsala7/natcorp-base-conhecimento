/**
 * ANEXO VINDO DE UM CARTÃO DE AÇÃO (18/12/2026 — atestado e abono pela NATI).
 *
 * O comprovante (atestado com CID, foto do documento) é dado de saúde: NÃO pode passar pela IA nem ficar em log.
 * Por isso ele não entra pelo chat (onde o anexo vira texto/visão para o modelo): entra por um campo `tipo:
 * "arquivo"` do cartão, vai do navegador direto para `/api/v1/acao` e dali para o banco do cliente, que o grava
 * como a tela grava. Esta função só confere o que chegou — puro e sem IO.
 *
 * Limite de 3 MB: o corpo de uma função na Vercel tem teto de 4,5 MB e o base64 cresce 1/3. Foto grande é
 * reduzida no navegador antes de sair (widget.js); PDF acima disso precisa ir pela tela.
 */
export const ANEXO_MAX_BYTES = 3 * 1024 * 1024;

const TIPOS: Record<string, (b: Buffer) => boolean> = {
  "application/pdf": (b) => b.subarray(0, 5).toString("latin1") === "%PDF-",
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
};

export type AnexoAcao = { nome: string; mime: string; base64: string; bytes: number };

export function lerAnexoDoCampo(v: unknown): { ok: true; anexo: AnexoAcao } | { ok: false; erro: string } {
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, erro: "Arquivo inválido." };
  const o = v as Record<string, unknown>;
  const mime = String(o.mime ?? "").trim().toLowerCase();
  const base64 = String(o.base64 ?? "").replace(/\s+/g, "");
  const nome = String(o.nome ?? "anexo").trim().replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").slice(0, 120) || "anexo";
  const conferir = TIPOS[mime];
  if (!conferir) return { ok: false, erro: "Envie o comprovante em PDF, JPG ou PNG." };
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return { ok: false, erro: "Arquivo inválido." };
  // tamanho decodificado sem decodificar tudo duas vezes
  const bytes = Math.floor((base64.length * 3) / 4) - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
  if (bytes > ANEXO_MAX_BYTES) return { ok: false, erro: "O arquivo passa de 3 MB. Envie uma foto menor ou anexe pela tela do sistema." };
  const cab = Buffer.from(base64.slice(0, 16), "base64");
  if (!conferir(cab)) return { ok: false, erro: "O conteúdo do arquivo não corresponde ao tipo informado." };
  return { ok: true, anexo: { nome, mime, base64, bytes } };
}

/**
 * Recusa de regra de negócio que volta com HTTP 200. Dois formatos: `{"erro": "..."}` (chamado interno) e
 * `{"ok": false, "erros": [...]}` (requisições pela NATI — as mensagens são as da própria tela). `null` = sucesso.
 */
export function erroDeNegocio(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  if (typeof d.erro === "string" && d.erro.trim()) return d.erro.trim();
  if (d.ok === false) {
    const lista = Array.isArray(d.erros) ? d.erros.map((x) => String(x ?? "").trim()).filter(Boolean) : [];
    return lista.length ? lista.join(" ") : "A tela não aceitou o pedido.";
  }
  return null;
}
