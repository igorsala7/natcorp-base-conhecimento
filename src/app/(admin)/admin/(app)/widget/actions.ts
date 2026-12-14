"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePermission, hasPermission } from "@/lib/auth/permissions";
import { audit } from "@/lib/auth/audit";
import {
  widgetUpsertSchema,
  saveWidgetKeyCore,
  widgetKeyOwner,
  regenerateWidgetKeyCore,
  deleteWidgetKeyCore,
} from "@/lib/widget/widget-core";

/**
 * Portão do ADMIN para os chatbots: sessão + RBAC + auditoria + revalidate.
 * A regra (validação e gravação) mora em `@/lib/widget/widget-core`, a mesma
 * que a API de gestão usa. Não duplique regra aqui.
 */
export type WidgetActionResult =
  | { ok: true; id?: string }
  | { ok: false; error: string };

function revalidar() {
  revalidatePath("/admin/widget");
  revalidatePath("/admin/chatbot");
}

/** Cria ou atualiza uma chave de widget. Exige widget.manage no espaço. */
export async function saveWidgetKey(input: unknown): Promise<WidgetActionResult> {
  const parsed = widgetUpsertSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };
  const { id, spaceId } = parsed.data;

  try {
    await requirePermission("widget.manage", spaceId);
  } catch {
    return { ok: false, error: "Sem permissão para gerenciar chaves neste espaço." };
  }

  const supabase = await createClient();
  let createdBy: string | null = null;
  if (!id) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    createdBy = user?.id ?? null;
  }
  const r = await saveWidgetKeyCore(supabase, parsed.data, {
    canView: (sid) => hasPermission("content.view", sid),
    createdBy,
  });
  if (!r.ok) return { ok: false, error: r.error };
  await audit({
    action: id ? "widget.update" : "widget.create",
    entityType: "widget_key",
    entityId: r.id,
    spaceId,
  });
  revalidar();
  return { ok: true, id: r.id };
}

/** Gera uma nova chave pública (revoga a antiga imediatamente). */
export async function regenerateWidgetKey(id: string): Promise<WidgetActionResult> {
  const supabase = await createClient();
  const spaceId = await widgetKeyOwner(supabase, id);
  if (!spaceId) return { ok: false, error: "Chave não encontrada." };
  try {
    await requirePermission("widget.manage", spaceId);
  } catch {
    return { ok: false, error: "Sem permissão." };
  }
  const r = await regenerateWidgetKeyCore(supabase, id, spaceId);
  if (!r.ok) return { ok: false, error: r.error };
  await audit({ action: "widget.regenerate", entityType: "widget_key", entityId: id, spaceId });
  revalidar();
  return { ok: true, id };
}

/** Exclui uma chave de widget. Exige widget.manage. */
export async function deleteWidgetKey(id: string): Promise<WidgetActionResult> {
  const supabase = await createClient();
  const spaceId = await widgetKeyOwner(supabase, id);
  if (!spaceId) return { ok: false, error: "Chave não encontrada." };
  try {
    await requirePermission("widget.manage", spaceId);
  } catch {
    return { ok: false, error: "Sem permissão." };
  }
  const r = await deleteWidgetKeyCore(supabase, id, spaceId);
  if (!r.ok) return { ok: false, error: r.error };
  await audit({ action: "widget.delete", entityType: "widget_key", entityId: id, spaceId });
  revalidar();
  return { ok: true };
}
