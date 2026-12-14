import { describe, it, expect } from "vitest";
import {
  widgetUpsertSchema,
  saveWidgetKeyCore,
  gravarEscopoWidget,
  type WidgetDb,
} from "./widget-core";

/** Banco falso: registra cada operação e devolve o que o teste mandar. */
function fakeDb(opts: { insertId?: string; failOn?: string; owner?: string | null } = {}) {
  const ops: { table: string; op: string; payload?: unknown }[] = [];
  const db = {
    from(table: string) {
      const chain = {
        select() {
          return {
            eq: () => ({
              maybeSingle: async () => ({ data: opts.owner ? { space_id: opts.owner } : null }),
            }),
          };
        },
        insert(payload: unknown) {
          ops.push({ table, op: "insert", payload });
          const res = { data: { id: opts.insertId ?? "novo-id" }, error: opts.failOn === `${table}.insert` ? { message: "x" } : null };
          return Object.assign(Promise.resolve(res), { select: () => ({ single: async () => res }) });
        },
        update(payload: unknown) {
          ops.push({ table, op: "update", payload });
          return { eq: async () => ({ error: opts.failOn === `${table}.update` ? { message: "falhou" } : null }) };
        },
        delete() {
          ops.push({ table, op: "delete" });
          return { eq: async () => ({ error: null }) };
        },
      };
      return chain;
    },
  };
  return { db: db as unknown as WidgetDb, ops };
}

const OWNER = "11111111-1111-4111-8111-111111111111";
const OUTRO = "22222222-2222-4222-8222-222222222222";

function entrada(extra: Record<string, unknown> = {}) {
  return widgetUpsertSchema.parse({
    spaceId: OWNER,
    name: "Chat RH",
    allowedOrigins: ["  https://a.com ", "", "https://b.com"],
    rateLimit: 30,
    active: true,
    config: {},
    ...extra,
  });
}

describe("widgetUpsertSchema", () => {
  it("aplica os padrões de kind, escopo e persona", () => {
    const v = entrada();
    expect(v.kind).toBe("widget");
    expect(v.scopeSpaceIds).toEqual([]);
    expect(v.systemPrompt).toBeNull();
  });

  it("recusa imagem javascript: no avatar", () => {
    const r = widgetUpsertSchema.safeParse({ ...entrada(), config: { avatarUrl: "javascript:alert(1)" } });
    expect(r.success).toBe(false);
  });
});

describe("saveWidgetKeyCore", () => {
  it("cria com origens limpas, chave pk_ e escopo contendo a dona", async () => {
    const { db, ops } = fakeDb({ insertId: "k1" });
    const r = await saveWidgetKeyCore(db, entrada({ systemPrompt: "  " }), { canView: async () => true, createdBy: "u1" });
    expect(r).toEqual({ ok: true, id: "k1", spaceId: OWNER });
    const ins = ops.find((o) => o.table === "widget_keys" && o.op === "insert")!.payload as Record<string, unknown>;
    expect(ins.allowed_origins).toEqual(["https://a.com", "https://b.com"]);
    expect(String(ins.public_key)).toMatch(/^pk_/);
    expect(ins.system_prompt).toBeNull();
    expect(ins.created_by).toBe("u1");
    const esc = ops.find((o) => o.table === "widget_key_spaces" && o.op === "insert")!.payload;
    expect(esc).toEqual([{ widget_key_id: "k1", space_id: OWNER }]);
  });

  it("atualiza sem gerar chave nova", async () => {
    const { db, ops } = fakeDb({ owner: OWNER });
    const id = "33333333-3333-4333-8333-333333333333";
    const r = await saveWidgetKeyCore(db, entrada({ id }), { canView: async () => true, createdBy: null });
    expect(r.ok).toBe(true);
    const upd = ops.find((o) => o.table === "widget_keys" && o.op === "update")!.payload as Record<string, unknown>;
    expect(upd).not.toHaveProperty("public_key");
  });

  it("devolve db_error quando o update falha", async () => {
    const { db } = fakeDb({ failOn: "widget_keys.update", owner: OWNER });
    const r = await saveWidgetKeyCore(db, entrada({ id: "33333333-3333-4333-8333-333333333333" }), {
      canView: async () => true,
      createdBy: null,
    });
    expect(r).toMatchObject({ ok: false, code: "db_error" });
  });
});

describe("saveWidgetKeyCore: dono vem do banco", () => {
  const id = "33333333-3333-4333-8333-333333333333";

  it("recusa alterar chave de outra documentação, sem gravar nada", async () => {
    const { db, ops } = fakeDb({ owner: OUTRO });
    const r = await saveWidgetKeyCore(db, entrada({ id }), { canView: async () => true, createdBy: null });
    expect(r).toMatchObject({ ok: false, code: "forbidden_space" });
    expect(ops).toHaveLength(0);
  });

  it("chave inexistente = not_found", async () => {
    const { db } = fakeDb({ owner: null });
    const r = await saveWidgetKeyCore(db, entrada({ id }), { canView: async () => true, createdBy: null });
    expect(r).toMatchObject({ ok: false, code: "not_found" });
  });
});

describe("gravarEscopoWidget", () => {
  it("recusa documentação que o ator não pode ver, sem tocar no escopo atual", async () => {
    const { db, ops } = fakeDb();
    const e = await gravarEscopoWidget(db, "k1", OWNER, [OUTRO], async (sid) => sid !== OUTRO);
    expect(e).toMatchObject({ code: "forbidden_space" });
    expect(ops).toHaveLength(0);
  });

  it("não pergunta permissão da dona e deduplica", async () => {
    const vistos: string[] = [];
    const { db, ops } = fakeDb();
    const e = await gravarEscopoWidget(db, "k1", OWNER, [OWNER, OUTRO, OUTRO], async (sid) => {
      vistos.push(sid);
      return true;
    });
    expect(e).toBeNull();
    expect(vistos).toEqual([OUTRO]);
    const esc = ops.find((o) => o.op === "insert")!.payload as unknown[];
    expect(esc).toHaveLength(2);
  });
});
