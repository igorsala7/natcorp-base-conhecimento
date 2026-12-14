import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { generatePublicKey } from "@/lib/widget/public-key";

/**
 * Núcleo dos chatbots (`widget_keys`), SEM sessão, auditoria nem revalidate.
 * Quem chama decide o portão: a Server Action do admin (`requirePermission` +
 * cliente do usuário, com RLS) ou a rota `/api/manage/v1/chatbots` (`authorize`
 * por escopo + cliente de serviço). Mesmo padrão de `content/publish-core.ts`:
 * uma regra, dois portões. Ver docs/api-gestao-natcorp-sistema.md.
 */
export type WidgetDb = SupabaseClient<Database>;

export type CoreResult =
  | { ok: true; id: string; spaceId: string }
  | { ok: false; error: string; code: CoreErrorCode };

export type CoreErrorCode = "validation" | "not_found" | "forbidden_space" | "db_error";

// http(s) OU o SVG do ícone (data URI): nada de javascript:/blob: num src que
// o widget injeta no site do cliente.
const imagemUrl = z
  .string()
  .max(2000)
  .refine(
    (v) => /^https?:\/\//.test(v) || v.startsWith("data:image/svg+xml"),
    "Use uma URL https ou escolha um ícone.",
  )
  .optional()
  .or(z.literal(""));

export const widgetConfigSchema = z.object({
  primaryColor: z.string().max(32).optional(),
  secondaryColor: z.string().max(32).optional(),
  title: z.string().max(60).optional(),
  subtitle: z.string().max(80).optional(),
  welcome: z.string().max(500).optional(),
  // Avatar do BOT (cabeçalho + respostas).
  avatarUrl: imagemUrl,
  /** Chave do catálogo de ícones: só para o editor reabrir mostrando a seleção. */
  avatarIcon: z.string().max(60).optional().or(z.literal("")),
  avatarShape: z.enum(["circle", "rounded", "square"]).optional(),
  // Imagem da BOLHA do widget (separada do avatar).
  launcherUrl: imagemUrl,
  launcherIcon: z.string().max(60).optional().or(z.literal("")),
  bubbleSize: z.enum(["sm", "md", "lg"]).optional(),
  suggestions: z.array(z.string().max(120)).max(6).optional(),
  position: z.enum(["right", "left"]).optional(),
  /** Varredura da tela do cliente como contexto p/ a IA (por widget). */
  scan: z.boolean().optional(),
  /** Assistente de formulário: ler campos + propor preenchimento (com confirmação). */
  formAssist: z.boolean().optional(),
});

export const widgetUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  spaceId: z.string().uuid(),
  name: z.string().min(1).max(80),
  allowedOrigins: z.array(z.string().max(200)).max(20),
  rateLimit: z.number().int().min(1).max(600),
  active: z.boolean(),
  config: widgetConfigSchema,
  /** 'widget' = embutir o chat num site; 'api' = acesso REST /api/v1/*. */
  kind: z.enum(["widget", "api"]).default("widget"),
  /** Documentações que este chatbot pode consultar (além da dona). */
  scopeSpaceIds: z.array(z.string().uuid()).max(50).default([]),
  /** Persona deste chatbot. Vazio = herda a da documentação dona. */
  systemPrompt: z.string().max(2000).nullable().default(null),
});

export type WidgetUpsertInput = z.infer<typeof widgetUpsertSchema>;

/** "Este ator pode ver a documentação X?" O admin checa RBAC; a API checa existência. */
export type CanViewSpace = (spaceId: string) => Promise<boolean>;

/**
 * Regrava o escopo de leitura da chave. Só entram documentações que o ator PODE
 * VER: senão bastaria conhecer o id de um espaço alheio para ampliar o alcance
 * do chatbot até ele. A RLS também barra; aqui o erro sai claro.
 */
export async function gravarEscopoWidget(
  db: WidgetDb,
  widgetKeyId: string,
  ownerSpaceId: string,
  scopeSpaceIds: string[],
  canView: CanViewSpace,
): Promise<{ error: string; code: CoreErrorCode } | null> {
  const desejados = [...new Set([ownerSpaceId, ...scopeSpaceIds])];
  for (const sid of desejados) {
    if (sid === ownerSpaceId) continue;
    if (!(await canView(sid))) {
      return { error: "Você não tem acesso a uma das documentações selecionadas.", code: "forbidden_space" };
    }
  }
  await db.from("widget_key_spaces").delete().eq("widget_key_id", widgetKeyId);
  const { error } = await db
    .from("widget_key_spaces")
    .insert(desejados.map((space_id) => ({ widget_key_id: widgetKeyId, space_id })));
  return error ? { error: `Falha ao salvar o escopo: ${error.message}`, code: "db_error" } : null;
}

/** Cria (sem `id`) ou atualiza (com `id`) um chatbot. A permissão já foi checada por quem chama. */
export async function saveWidgetKeyCore(
  db: WidgetDb,
  input: WidgetUpsertInput,
  opts: { canView: CanViewSpace; createdBy: string | null },
): Promise<CoreResult> {
  const { id, spaceId, name, allowedOrigins, rateLimit, active, config, kind, scopeSpaceIds, systemPrompt } =
    input;
  const origins = allowedOrigins.map((o) => o.trim()).filter(Boolean);
  const prompt = systemPrompt?.trim() || null;

  if (id) {
    // O dono vem do BANCO, nunca do pedido. A permissão de quem chama foi checada
    // contra `spaceId`; se a chave for de outro espaço, recusar. Sem isto, com o
    // cliente de serviço da API (sem RLS), quem gerencia o espaço A alteraria um
    // chatbot do espaço B passando o id dele.
    const dono = await widgetKeyOwner(db, id);
    if (!dono) return { ok: false, error: "Chave não encontrada.", code: "not_found" };
    if (dono !== spaceId) {
      return { ok: false, error: "Esta chave pertence a outra documentação.", code: "forbidden_space" };
    }
    const { error } = await db
      .from("widget_keys")
      .update({
        name,
        allowed_origins: origins,
        rate_limit: rateLimit,
        active,
        config: config as Json,
        system_prompt: prompt,
      })
      .eq("id", id);
    if (error) return { ok: false, error: `Falha ao salvar: ${error.message}`, code: "db_error" };
    const e = await gravarEscopoWidget(db, id, spaceId, scopeSpaceIds, opts.canView);
    if (e) return { ok: false, ...e };
    return { ok: true, id, spaceId };
  }

  const { data: created, error } = await db
    .from("widget_keys")
    .insert({
      space_id: spaceId,
      name,
      kind,
      public_key: generatePublicKey(),
      allowed_origins: origins,
      rate_limit: rateLimit,
      active,
      config: config as Json,
      system_prompt: prompt,
      created_by: opts.createdBy,
    })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: `Falha ao criar: ${error?.message}`, code: "db_error" };
  const e = await gravarEscopoWidget(db, created.id, spaceId, scopeSpaceIds, opts.canView);
  if (e) return { ok: false, ...e };
  return { ok: true, id: created.id, spaceId };
}

/** Dono (espaço) de um chatbot, para quem chama checar a permissão antes de agir. */
export async function widgetKeyOwner(db: WidgetDb, id: string): Promise<string | null> {
  const { data } = await db.from("widget_keys").select("space_id").eq("id", id).maybeSingle();
  return data?.space_id ?? null;
}

/**
 * Gera uma nova chave pública (revoga a antiga na hora). `spaceId` TEM de vir de
 * `widgetKeyOwner`, nunca do corpo de uma requisição. Idem para o delete.
 */
export async function regenerateWidgetKeyCore(db: WidgetDb, id: string, spaceId: string): Promise<CoreResult> {
  const { error } = await db.from("widget_keys").update({ public_key: generatePublicKey() }).eq("id", id);
  if (error) return { ok: false, error: `Falha: ${error.message}`, code: "db_error" };
  return { ok: true, id, spaceId };
}

/** Exclui um chatbot (a FK leva `widget_key_spaces` junto). */
export async function deleteWidgetKeyCore(db: WidgetDb, id: string, spaceId: string): Promise<CoreResult> {
  const { error } = await db.from("widget_keys").delete().eq("id", id);
  if (error) return { ok: false, error: `Falha: ${error.message}`, code: "db_error" };
  return { ok: true, id, spaceId };
}
