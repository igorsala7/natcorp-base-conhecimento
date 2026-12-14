import { createHash } from "node:crypto";

/**
 * Regras PURAS das rotas de escrita da API de gestão (Fase 3): ator, prévia do
 * dry_run, diff e normalizações. Contrato: docs/api-gestao-natcorp-sistema.md.
 */

/** Cabeçalho com quem clicou "Aplicar" no portal. Obrigatório em toda escrita. */
export const CABECALHO_ATOR = "x-natcorp-ator";

export function lerAtor(headers: Headers): string | null {
  const v = (headers.get(CABECALHO_ATOR) ?? "").trim();
  return v && v.length <= 200 ? v : null;
}

/** `?dry_run=1` (ou `true`): valida e devolve a prévia, sem gravar. */
export function ehDryRun(url: URL): boolean {
  const v = (url.searchParams.get("dry_run") ?? "").toLowerCase();
  return v === "1" || v === "true";
}

function igual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Campos de topo que mudam entre `antes` e `depois` (criação: todos os de `depois`). */
export function camposAlterados(antes: Record<string, unknown> | null, depois: Record<string, unknown> | null): string[] {
  if (!depois) return antes ? Object.keys(antes) : [];
  if (!antes) return Object.keys(depois);
  const chaves = new Set([...Object.keys(antes), ...Object.keys(depois)]);
  return [...chaves].filter((k) => !igual(antes[k], depois[k])).sort();
}

export type Previa = {
  dry_run: true;
  acao: "criar" | "alterar" | "regenerar" | "excluir";
  recurso: string;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
  campos_alterados: string[];
  efeitos: string[];
};

/** Formato FIXO do dry_run: o cartão do portal desenha o diff a partir dele. */
export function previa(
  acao: Previa["acao"],
  recurso: string,
  antes: Record<string, unknown> | null,
  depois: Record<string, unknown> | null,
  efeitos: string[] = [],
): Previa {
  return { dry_run: true, acao, recurso, antes, depois, campos_alterados: camposAlterados(antes, depois), efeitos };
}

/** Persona: mesma regra do admin (updateSpaceChatPrompt): trim, até 2.000, vazio = padrão (null). */
export function normalizarPersona(texto: unknown): string | null {
  if (texto === null || texto === undefined) return null;
  return String(texto).trim().slice(0, 2000) || null;
}

/** Hash do corpo para a Idempotency-Key: mesma chave com corpo diferente é recusada. */
export function hashCorpo(metodo: string, caminho: string, corpo: string): string {
  return createHash("sha256").update(`${metodo.toUpperCase()} ${caminho}\n${corpo}`).digest("hex");
}

export const IDEMPOTENCIA_VALIDADE_MS = 24 * 60 * 60 * 1000;

/** Primeira mensagem legível de um erro do Zod, com o campo. */
export function mensagemZod(issues: { path: PropertyKey[]; message: string }[]): string {
  const i = issues[0];
  if (!i) return "Dados inválidos.";
  const campo = i.path.map(String).join(".");
  return campo ? `${campo}: ${i.message}` : i.message;
}
