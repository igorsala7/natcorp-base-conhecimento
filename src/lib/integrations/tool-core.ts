import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { syncToolEmbedding, syncToolBaseEmbeddings } from "@/lib/integrations/tool-catalog";
import { invalidateBaseContext } from "@/lib/integrations/resolve";
import {
  montarLinhaTool,
  linhasAcessoPorBase,
  linhasModulos,
  linhasDesempate,
  aplicarRegrasOracle,
  type ToolInput,
} from "@/lib/integrations/tool-rules";

/**
 * Núcleo das ferramentas, SEM sessão, auditoria nem revalidate. Quem chama já
 * checou `integrations.manage`. Gravar uma ferramenta mexe no FUNIL do chat
 * (embedding, acesso por base, módulos, desempate): é superfície medida, ver
 * CLAUDE.md Parte 0. Ver docs/api-gestao-natcorp-sistema.md.
 */
export type ToolDb = SupabaseClient<Database>;

export type ToolErrorCode = "duplicate" | "priority_cycle" | "db_error" | "validation";
export type ToolCoreResult = { ok: true; id: string } | { ok: false; error: string; code: ToolErrorCode; id?: string };

export async function saveToolCore(db: ToolDb, entrada: ToolInput, createdBy: string | null): Promise<ToolCoreResult> {
  const regras = aplicarRegrasOracle(entrada);
  if (!regras.ok) return { ok: false, error: regras.erro, code: "validation" };
  const t = regras.tool;
  const linha = montarLinhaTool(t, new Date().toISOString());

  let toolId: string;
  if (t.id) {
    const { error } = await db.from("ai_tools").update(linha).eq("id", t.id);
    if (error) {
      if (error.code === "23505") return { ok: false, error: "Já existe uma tool com essa chave.", code: "duplicate" };
      return { ok: false, error: `Falha ao salvar: ${error.message}`, code: "db_error" };
    }
    toolId = t.id;
  } else {
    const { data, error } = await db
      .from("ai_tools")
      .insert({ ...linha, created_by: createdBy })
      .select("id")
      .single();
    if (error || !data) {
      if (error?.code === "23505") return { ok: false, error: "Já existe uma tool com essa chave.", code: "duplicate" };
      return { ok: false, error: `Falha ao criar: ${error?.message}`, code: "db_error" };
    }
    toolId = data.id;
  }

  // Catálogo semântico: recalcula o embedding (name + description) para o
  // roteador de fonte casar a mensagem com a tool certa. Best-effort: não
  // derruba o salvamento se o provedor de embedding falhar.
  await syncToolEmbedding(db, toolId, t.name, t.description, { searchTerms: t.search_terms, responseHint: t.response_hint });

  // E o vetor POR BASE (enriquecido com a ontologia do cliente): senão editar a
  // descrição melhoraria o roteamento global e deixaria o da base velho, que é
  // justamente o que o chat consulta primeiro.
  for (const b of t.bases ?? []) {
    const { data: base } = await db.from("ai_bases").select("base_code").eq("id", b.id).maybeSingle();
    if (base?.base_code) await syncToolBaseEmbeddings(db, base.base_code, { toolIds: [toolId], force: true });
  }

  // Acesso por base: reescreve ai_base_tools só quando `bases` foi enviado.
  if (t.bases) {
    await db.from("ai_base_tools").delete().eq("tool_id", toolId);
    if (t.bases.length) await db.from("ai_base_tools").insert(linhasAcessoPorBase(toolId, t.bases));
  }

  // Tags de módulo (vínculo GLOBAL, em texto). Só reescreve quando enviado.
  if (t.modulos) {
    await db.from("ai_tool_modules").delete().eq("tool_id", toolId);
    const linhas = linhasModulos(toolId, t.modulos);
    if (linhas.length) await db.from("ai_tool_modules").insert(linhas);
  }

  // Desempates PAREADOS em que esta tool é a VENCEDORA. Reescreve só o lado dela:
  // salvar a tool A não pode apagar em silêncio a preferência que B declarou.
  if (t.vence_de) {
    await db.from("ai_tool_priority_rules").delete().eq("winner_tool_id", toolId);
    const linhas = linhasDesempate(toolId, t.vence_de, createdBy);
    if (linhas.length) {
      const { error } = await db.from("ai_tool_priority_rules").insert(linhas);
      // 23514 = o trigger de ciclo (a regra inversa já existe). Erro explicado.
      if (error) {
        invalidateBaseContext();
        return error.code === "23514"
          ? {
              ok: false,
              id: toolId,
              code: "priority_cycle",
              error: "Uma dessas ferramentas já está declarada como vencedora sobre esta. Remova a regra inversa antes.",
            }
          : { ok: false, id: toolId, code: "db_error", error: `Tool salva, mas o desempate falhou: ${error.message}` };
      }
    }
  }

  invalidateBaseContext();
  return { ok: true, id: toolId };
}

/** Exclui a ferramenta. Ativações por base e vínculos com agentes caem por cascade. */
export async function deleteToolCore(db: ToolDb, id: string): Promise<ToolCoreResult> {
  const { error } = await db.from("ai_tools").delete().eq("id", id);
  if (error) return { ok: false, error: `Falha ao excluir: ${error.message}`, code: "db_error" };
  invalidateBaseContext();
  return { ok: true, id };
}
