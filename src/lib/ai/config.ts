import "server-only";
import {
  wrapLanguageModel,
  wrapEmbeddingModel,
  type LanguageModelMiddleware,
  type EmbeddingModelMiddleware,
} from "ai";
import type { LanguageModelV3StreamPart, LanguageModelV3Usage } from "@ai-sdk/provider";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { circuitoAberto, registrarSucesso, registrarFalha, CircuitOpenError } from "./circuit-breaker";
import { comReserva } from "./reserva";
import { createAdminClient } from "@/lib/supabase/admin";
import { tryDecryptSecret } from "@/lib/crypto/secrets";
import {
  EMBEDDING_DIM,
  PROVIDER_BASE_URL,
  precisaDimensoes,
  recusaTemperatura,
  type ProviderKind,
  type Purpose,
} from "@/lib/ai/catalog";
import type { TrackingKey } from "@/lib/chat/tracking";
import { resolverContexto } from "./usage-context";

/**
 * Contexto do consumo: se a chamada veio do SISTEMA (importador, editor, busca…)
 * ou de um USUÁRIO (chat do widget/portal) e, nesse caso, a identidade de
 * rastreio (p_*), para o relatório de Consumo de IA filtrar por usuário.
 */
export type UsageMeta = {
  kind?: "system" | "user";
  /**
   * Porta de entrada — decide se é COBRÁVEL (só `widget`). Normalmente vem do
   * contexto do turno (`usage-context.ts`); a chamada principal do chat passa
   * explícito de propósito: ela é registrada de dentro do `TransformStream` do
   * streaming, e se o contexto assíncrono não sobrevivesse até lá o maior
   * consumo do turno sairia da fatura sem ninguém notar.
   */
  origem?: "widget" | "portal" | "admin" | "sistema";
  turnId?: string;
  conversationId?: string;
  /**
   * RÓTULO CONTÁBIL, quando ele difere da finalidade que escolhe o modelo.
   *
   * `languageModel("chat")` significa duas coisas hoje: "use o modelo
   * configurado para chat" E "grave isto como chat na fatura". Só que a
   * varredura de ontologia, a tradução da interface, o scan de ícones e o
   * chunking também querem o modelo de chat — e viravam 4.248 linhas de
   * `purpose='chat'` em 20 dias (13,3M tokens), misturadas com a conversa do
   * usuário no relatório de Consumo. Olhando o custo por finalidade, era
   * impossível saber o que era atendimento e o que era trabalho de importador.
   *
   * Com o rótulo, a escolha do modelo continua em "chat" e a contabilidade
   * recebe o nome verdadeiro. Ausente, nada muda.
   */
  rotulo?: string;
} & Partial<Record<TrackingKey, string>>;

/**
 * Resolução do provedor de IA por FINALIDADE (chat, embeddings, importação).
 *
 * A configuração vive no banco (`ai_assignments` + `ai_providers`) e é
 * administrada pela tela. As env vars antigas continuam valendo como
 * **fallback**: sem nenhum registro no banco, o sistema se comporta exatamente
 * como antes desta mudança. É o que evita um big-bang no primeiro deploy.
 *
 * A leitura usa service-role porque a chave mora em `ai_provider_keys`, tabela
 * sem grant nenhum para `authenticated` — a proteção por COLUNA não funciona
 * neste banco (o Supabase reconcede privilégios de tabela e sobrepõe).
 */

export { EMBEDDING_DIM };

// ── Fallback por env (o comportamento anterior a esta mudança) ────────────
const ENV_CHAT_PROVIDER = (process.env.AI_PROVIDER || "anthropic") as ProviderKind;
const ENV_CHAT_MODEL = process.env.CHAT_MODEL || "claude-opus-4-8";
const ENV_EMBEDDING_PROVIDER = (process.env.EMBEDDING_PROVIDER || "openai") as ProviderKind;
const ENV_EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "text-embedding-3-small";

export const AI_PROVIDER = ENV_CHAT_PROVIDER;
export const CHAT_MODEL = ENV_CHAT_MODEL;
export const EMBEDDING_PROVIDER = ENV_EMBEDDING_PROVIDER;
export const EMBEDDING_MODEL = ENV_EMBEDDING_MODEL;

export type ResolvedAi = {
  kind: ProviderKind;
  model: string;
  apiKey: string;
  baseUrl?: string;
  /** De onde veio — a tela mostra isso para não haver dúvida. */
  origem: "banco" | "env";
  /**
   * Quem refaz a chamada se ESTE provedor falhar (crédito, chave, limite, fora
   * do ar). Só do banco, e nunca em embedding/OCR — ver `reserva.ts`.
   */
  reserva?: ResolvedAi;
};

/**
 * Cache curto. Sem ele, cada token de streaming poderia disparar consulta — e
 * a configuração muda raramente. 30 s é o atraso máximo entre salvar na tela e
 * a mudança valer.
 */
const TTL_MS = 30_000;
// Chave = `${base}:${purpose}` (base '' = padrão global).
const cache = new Map<string, { at: number; valor: ResolvedAi | null }>();

/** Limpa o cache — chamar depois de salvar a configuração. */
export function invalidateAiCache(): void {
  cache.clear();
}

/**
 * Timeout por finalidade. Nenhuma chamada de IA passava `abortSignal`: um
 * provedor lento travava a Server Action até o limite da plataforma, e o
 * usuário só via a tela parada.
 *
 * Os valores refletem o trabalho de cada uma: embedding de uma pergunta é
 * quase instantâneo e está no caminho crítico de toda busca do RAG; a
 * reformatação de layout roda por segmento e pode levar dezenas de segundos.
 */
const TIMEOUT_MS: Record<Purpose | "embedding_query" | "ontology_scan", number> = {
  chat: 60_000,
  chat_ferramentas: 60_000, // turno agêntico (ferramentas) — mesma folga do chat
  report_analysis: 60_000, // análise pura do relatório — mesma folga do chat
  query_rewrite: 15_000, // caminho crítico do chat — modelo rápido
  embedding: 120_000,
  embedding_query: 15_000,
  import_structure: 90_000,
  import_layout: 120_000,
  editor_text: 60_000,
  editor_generate: 90_000,
  transcricao: 180_000, // áudio pode ser longo — Whisper leva mais tempo
  ocr: 120_000, // PDF de várias páginas: a extração roda antes do modelo responder
  ontology_scan: 120_000, // lê lotes grandes de texto por chamada (usa a IA do Chat)
};

/**
 * Finalidades que NÃO herdam o provedor do Chat quando estão sem atribuição.
 *
 * Embedding: modelo de chat não gera vetor. OCR: o documento é pessoal (RG,
 * CPF, atestado médico) e só pode ir para o provedor que o administrador
 * apontou para ESTA finalidade, sabendo onde ele processa. Herdar o Chat
 * mandaria o documento para fora do país sem ninguém ter escolhido isso.
 */
const NAO_HERDA_CHAT = new Set<Purpose>(["chat", "embedding", "ocr"]);

/** `abortSignal` pronto para passar às funções do AI SDK. */
export function aiTimeout(purpose: Purpose | "embedding_query" | "ontology_scan"): AbortSignal {
  return AbortSignal.timeout(TIMEOUT_MS[purpose]);
}

/** Mensagem honesta quando o erro foi timeout, e não falha do provedor. */
export function ehTimeout(e: unknown): boolean {
  return (
    e instanceof Error &&
    (e.name === "TimeoutError" ||
      e.name === "AbortError" ||
      e.message.includes("aborted"))
  );
}

function doEnv(purpose: Purpose): ResolvedAi | null {
  // OCR não tem env própria e não pode cair na do chat (ver NAO_HERDA_CHAT).
  if (purpose === "ocr") return null;
  if (purpose === "embedding") {
    const apiKey = process.env.EMBEDDING_API_KEY;
    if (!apiKey) return null;
    return {
      kind: ENV_EMBEDDING_PROVIDER,
      model: ENV_EMBEDDING_MODEL,
      apiKey,
      origem: "env",
    };
  }
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) return null;
  return { kind: ENV_CHAT_PROVIDER, model: ENV_CHAT_MODEL, apiKey, origem: "env" };
}

/**
 * `semCredito` lê o modelo de CONTINGÊNCIA da mesma linha.
 *
 * Quando a base zera o crédito, o assistente não perde ferramenta nenhuma
 * (regra do dono, 24/09): ele bareteia. Se a finalidade não tiver
 * contingência configurada, devolve `null` e a cascata segue para o degrau de
 * cima — nunca para um corte. Ausência de configuração não pode reintroduzir
 * o comportamento que a regra nova existe para remover.
 */
async function doBanco(
  purpose: Purpose,
  base: string,
  semCredito = false,
): Promise<ResolvedAi | null> {
  try {
    const supabase = createAdminClient();
    const { data: atrib } = await supabase
      .from("ai_assignments")
      .select("model, provider_id, model_sem_credito, provider_sem_credito, model_reserva, provider_reserva")
      .eq("purpose", purpose)
      .eq("base_code", base)
      .maybeSingle();
    if (!atrib) return null;

    const modelo = semCredito ? atrib.model_sem_credito : atrib.model;
    const providerId = semCredito ? atrib.provider_sem_credito : atrib.provider_id;
    // Sem contingência nesta linha: quem chama decide o degrau seguinte.
    if (!modelo || !providerId) return null;

    const cfg = await configDoProvedor(providerId, modelo);
    if (!cfg) return null;
    // Reserva: o banco já recusa em embedding/OCR; aqui é a segunda tranca.
    if (atrib.model_reserva && atrib.provider_reserva && purpose !== "embedding" && purpose !== "ocr") {
      const reserva = await configDoProvedor(atrib.provider_reserva, atrib.model_reserva);
      // Reserva igual ao principal não protege de nada: ignora.
      if (reserva && !(reserva.kind === cfg.kind && reserva.model === cfg.model)) cfg.reserva = reserva;
    }
    return cfg;
  } catch {
    // Banco indisponível não pode derrubar o chat se a env ainda serve.
    return null;
  }
}

/** Provedor ATIVO + chave que abre → config pronta. `null` em qualquer falta. */
async function configDoProvedor(providerId: string, modelo: string): Promise<ResolvedAi | null> {
  const supabase = createAdminClient();
  const { data: prov } = await supabase
    .from("ai_providers")
    .select("kind, base_url, active")
    .eq("id", providerId)
    .maybeSingle();
  if (!prov || !prov.active) return null;

  const { data: chave } = await supabase
    .from("ai_provider_keys")
    .select("api_key_enc")
    .eq("provider_id", providerId)
    .maybeSingle();
  const apiKey = tryDecryptSecret(chave?.api_key_enc);
  if (!apiKey) return null;

  return {
    kind: prov.kind as ProviderKind,
    model: modelo,
    apiKey,
    baseUrl: prov.base_url ?? undefined,
    origem: "banco",
  };
}

/**
 * Configuração efetiva de uma finalidade: atribuição própria no banco →
 * atribuição de CHAT no banco → env.
 *
 * O degrau do meio existe porque finalidades de linguagem novas (ex.:
 * editor_text) nascem sem atribuição — e quem configurou um provedor na tela
 * do Sistema espera que TODAS as finalidades de texto o usem, não que uma
 * caia silenciosamente numa AI_API_KEY antiga da env (foi exatamente o bug:
 * chat no banco funcionando e o editor falhando numa chave sem créditos).
 * Embeddings ficam de fora: modelo de chat não gera vetor.
 */
export async function resolveAi(
  purpose: Purpose,
  base = "",
  /**
   * A base está SEM CRÉDITO. Procura o modelo de contingência antes do normal.
   *
   * Regra do dono (24/09): crédito zerado não corta ferramenta, bareteia o
   * modelo. A cascata da contingência é própria e mais curta — atribuição da
   * base, padrão global, contingência do CHAT —, e quando nenhuma existe ela
   * CAI NA RESOLUÇÃO NORMAL. Nunca devolve `null` por falta de contingência:
   * ficar sem modelo seria o corte de novo, por outro caminho.
   */
  semCredito = false,
): Promise<ResolvedAi | null> {
  if (purpose === "embedding") base = ""; // vetores consistentes → embedding é sempre global
  const agora = Date.now();
  const key = (semCredito ? "sc:" : "") + base + ":" + purpose;
  const hit = cache.get(key);
  if (hit && agora - hit.at < TTL_MS) return hit.valor;

  const contingencia = semCredito
    ? ((base ? await doBanco(purpose, base, true) : null) ??
      (await doBanco(purpose, "", true)) ??
      (!NAO_HERDA_CHAT.has(purpose)
        ? ((base ? await doBanco("chat", base, true) : null) ??
          (await doBanco("chat", "", true)))
        : null))
    : null;

  // Override da base → padrão global (base '') → chat (base/padrão) para finalidades
  // novas sem atribuição própria → env.
  const valor =
    contingencia ??
    (base ? await doBanco(purpose, base) : null) ??
    (await doBanco(purpose, "")) ??
    (!NAO_HERDA_CHAT.has(purpose)
      ? ((base ? await doBanco("chat", base) : null) ?? (await doBanco("chat", "")))
      : null) ??
    doEnv(purpose);
  cache.set(key, { at: agora, valor });
  return valor;
}

export async function hasAiKey(purpose: Purpose = "chat"): Promise<boolean> {
  return (await resolveAi(purpose)) !== null;
}

export async function hasEmbeddingKey(): Promise<boolean> {
  return (await resolveAi("embedding")) !== null;
}

/** URL efetiva: a cadastrada na tela (gateway/proxy) vence a padrão do provedor. */
export function baseUrlDe(cfg: Pick<ResolvedAi, "kind" | "baseUrl">): string | undefined {
  return cfg.baseUrl || PROVIDER_BASE_URL[cfg.kind];
}

function instanciar(cfg: ResolvedAi) {
  const baseURL = baseUrlDe(cfg);
  const opts = { apiKey: cfg.apiKey, ...(baseURL ? { baseURL } : {}) };
  switch (cfg.kind) {
    case "openai":
      return createOpenAI(opts)(cfg.model);
    case "maritaca":
      // Protocolo OpenAI, mas pela CHAT COMPLETIONS (`/chat/completions`), o
      // caminho que a doc da Maritaca documenta igual no cURL e no SDK. O
      // padrão do SDK seria a Responses API, que a doc mostra ora com, ora
      // sem `/v1` — apostar nisso é descobrir o 404 em produção. O cache é
      // automático e volta em `prompt_tokens_details.cached_tokens`, que o
      // SDK já converte em `cacheRead` para o faturamento.
      return createOpenAI({ ...opts, name: "maritaca" }).chat(cfg.model);
    case "google":
      return createGoogleGenerativeAI(opts)(cfg.model);
    default: {
      const modelo = createAnthropic(opts)(cfg.model);
      if (!recusaTemperatura(cfg.kind, cfg.model)) return modelo;
      return wrapLanguageModel({ model: modelo, middleware: semTemperatura });
    }
  }
}

/** Tira `temperature` da chamada para o modelo que o recusa (ver `recusaTemperatura`). */
const semTemperatura: LanguageModelMiddleware = {
  specificationVersion: "v3",
  transformParams: async ({ params }) => ({ ...params, temperature: undefined }),
};

/**
 * Registro de consumo (tokens de envio/recebimento) por provedor e modelo.
 *
 * É AGUARDADO dentro do middleware (não fire-and-forget): um insert solto após
 * a resposta/stream terminar é descartado quando o runtime encerra a função —
 * era essa a causa de "conta menos chamadas do que o real". À prova de falhas
 * mesmo assim: um erro de gravação é registrado no log e NUNCA derruba a
 * chamada de IA. Reusa o service-role que `doBanco` já usa aqui (a tabela
 * `ai_usage` só tem policy de leitura; a escrita passa por fora do RLS).
 */
async function logUsage(row: {
  provider: ProviderKind;
  model: string;
  purpose: Purpose;
  input: number;
  output: number;
  /** Fatias DENTRO de `input` (ver `tokensDe`) — preço diferente do token novo. */
  cacheRead?: number;
  cacheWrite?: number;
  meta?: UsageMeta;
}): Promise<void> {
  try {
    const supabase = createAdminClient();
    // Identidade + porta de entrada + turno. O `meta` explícito manda no que
    // define; o resto vem do contexto do turno — é o que faz a reescrita de
    // consulta e os embeddings de um turno do widget caírem na fatura do
    // cliente certo em vez de virarem consumo órfão (ver usage-context.ts).
    const ctx = resolverContexto(row.meta);
    const { error } = await supabase.from("ai_usage").insert({
      provider: row.provider,
      model: row.model,
      // O rótulo contábil vence a finalidade que escolheu o modelo — ver `rotulo`.
      purpose: row.meta?.rotulo?.trim() || row.purpose,
      input_tokens: row.input,
      output_tokens: row.output,
      total_tokens: row.input + row.output,
      cache_read_tokens: row.cacheRead ?? 0,
      cache_write_tokens: row.cacheWrite ?? 0,
      kind: ctx.kind,
      origem: ctx.origem,
      turn_id: ctx.turnId,
      conversation_id: ctx.conversationId,
      ...ctx.p,
    });
    if (error) console.error("[ai_usage] falha ao registrar consumo:", error.message);
  } catch (e) {
    // Nunca propagar: o registro é secundário à resposta da IA.
    console.error("[ai_usage] erro ao registrar consumo:", e instanceof Error ? e.message : e);
  }
}

/**
 * Registro de consumo para chamadas que NÃO passam pelo AI SDK (e portanto
 * pelo middleware de `comRegistro`) — hoje, o OCR direto na Maritaca, que
 * precisa do `extracted_files` que o SDK não expõe. Sem isto, essas chamadas
 * sumiriam do relatório de Consumo e da fatura.
 */
export async function registrarUsoDireto(row: {
  provider: ProviderKind;
  model: string;
  purpose: Purpose;
  input: number;
  output: number;
  cacheRead?: number;
  meta?: UsageMeta;
}): Promise<void> {
  await logUsage(row);
}

/** No nível da spec V3, o uso vem aninhado; o total não existe pronto. */
/**
 * Quebra do consumo, com a parte de CACHE separada.
 *
 * `input` continua sendo o TOTAL de entrada (é assim que o provedor conta), e
 * `cacheRead`/`cacheWrite` são fatias DENTRO dele — nunca somar por fora, ou o
 * total dobra. A separação existe porque os três têm preço diferente: entrada
 * nova 1×, leitura de cache ~0,1×, escrita ~1,25×. Sem ela, faturar pelo total
 * superestima o custo (medido: ~45% num turno real com o cache quente).
 */
function tokensDe(usage: LanguageModelV3Usage): {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
} {
  const inp = usage.inputTokens;
  return {
    input: inp?.total ?? 0,
    output: usage.outputTokens?.total ?? 0,
    cacheRead: inp?.cacheRead ?? 0,
    cacheWrite: inp?.cacheWrite ?? 0,
  };
}

/**
 * Envolve o modelo de linguagem para registrar o consumo — num ponto único,
 * cobrindo chat, importador, editor e busca. `cfg`/`purpose` ficam presos no
 * fecho no momento do wrap (o modelo é reinstanciado a cada chamada).
 */
function comRegistro(model: ReturnType<typeof instanciar>, cfg: ResolvedAi, purpose: Purpose, meta?: UsageMeta) {
  const registrar = (usage: LanguageModelV3Usage) => {
    const { input, output, cacheRead, cacheWrite } = tokensDe(usage);
    return logUsage({ provider: cfg.kind, model: cfg.model, purpose, input, output, cacheRead, cacheWrite, meta });
  };
  const cbKey = cfg.kind + ":" + cfg.model; // disjuntor por provedor+modelo
  const middleware: LanguageModelMiddleware = {
    specificationVersion: "v3",
    wrapGenerate: async ({ doGenerate }) => {
      if (circuitoAberto(cbKey)) throw new CircuitOpenError(cfg.kind);
      try {
        const result = await doGenerate();
        registrarSucesso(cbKey);
        await registrar(result.usage); // aguardado: senão o insert some ao retornar
        return result;
      } catch (e) {
        registrarFalha(cbKey, e);
        throw e;
      }
    },
    wrapStream: async ({ doStream }) => {
      if (circuitoAberto(cbKey)) throw new CircuitOpenError(cfg.kind);
      try {
        const { stream, ...rest } = await doStream();
        const transformed = stream.pipeThrough(
          new TransformStream<LanguageModelV3StreamPart, LanguageModelV3StreamPart>({
            // `transform` async: o stream aguarda a gravação antes de fechar, então
            // a função não é encerrada com o insert pendente (a causa da subcontagem).
            async transform(chunk, controller) {
              if (chunk.type === "finish") {
                registrarSucesso(cbKey);
                await registrar(chunk.usage);
              } else if (chunk.type === "error") {
                registrarFalha(cbKey, (chunk as { error?: unknown }).error);
              }
              controller.enqueue(chunk);
            },
          }),
        );
        return { stream: transformed, ...rest };
      } catch (e) {
        registrarFalha(cbKey, e); // falha ao ABRIR o stream (conexão/429)
        throw e;
      }
    },
  };
  return wrapLanguageModel({ model, middleware });
}

/** Estimativa de tokens (~4 caracteres por token) pelo texto enviado — usada só
 *  quando o provedor NÃO reporta o uso, para o faturamento nunca contar zero. */
function estimarTokensEmbedding(values: unknown): number {
  if (!Array.isArray(values)) return 0;
  let chars = 0;
  for (const v of values) chars += typeof v === "string" ? v.length : String(v ?? "").length;
  return Math.ceil(chars / 4);
}

/** Middleware de registro para embeddings — só há tokens de ENTRADA (envio). */
function embMiddleware(cfg: ResolvedAi): EmbeddingModelMiddleware {
  return {
    specificationVersion: "v3",
    wrapEmbed: async ({ doEmbed, params }) => {
      const result = await doEmbed();
      // Alguns provedores (ex.: Google gemini-embedding) NÃO devolvem a contagem de
      // tokens do embedding → o registro ficava em 0 (subcontagem no faturamento).
      // Quando o provedor reporta, usa o valor real; senão, ESTIMA pelo texto enviado.
      const reportado = result.usage?.tokens;
      const input = typeof reportado === "number" && reportado > 0
        ? reportado
        : estimarTokensEmbedding(params.values);
      await logUsage({
        provider: cfg.kind,
        model: cfg.model,
        purpose: "embedding",
        input,
        output: 0,
      });
      return result;
    },
  };
}

/** Modelo de linguagem de uma finalidade (chat, importação…). `meta` atribui o
 *  consumo a um usuário (chat) em vez do sistema. */
export async function languageModel(
  purpose: Purpose = "chat",
  meta?: UsageMeta,
  base = "",
  /** Base sem crédito: usa o modelo de contingência, se houver. */
  semCredito = false,
) {
  const cfg = await resolveAi(purpose, base, semCredito);
  if (!cfg) {
    throw new Error(
      "Nenhuma IA configurada para esta finalidade. Cadastre uma conta em Inteligência artificial › Contas de IA, ou defina AI_API_KEY.",
    );
  }
  return montarModelo(cfg, purpose, meta);
}

/**
 * Principal com registro de consumo e, se configurada, a RESERVA por trás.
 * Cada um registra o próprio consumo: a fatura sai no provedor que respondeu.
 */
function montarModelo(cfg: ResolvedAi, purpose: Purpose, meta?: UsageMeta) {
  const principal = comRegistro(instanciar(cfg), cfg, purpose, meta);
  if (!cfg.reserva || purpose === "embedding" || purpose === "ocr") return principal;
  const reserva = comRegistro(instanciar(cfg.reserva), cfg.reserva, purpose, meta);
  return comReserva(principal, reserva, {
    principal: `${cfg.kind}:${cfg.model}`,
    reserva: `${cfg.reserva.kind}:${cfg.reserva.model}`,
  });
}

/** Modelo de chat (streamText/generateObject/generateText). `base` = p_base do
 *  cliente para usar a config PRÓPRIA da base (senão, o padrão global). */
export async function chatModel(meta?: UsageMeta, base = "", semCredito = false) {
  return languageModel("chat", meta, base, semCredito);
}

/** Resolve a config de um provider pelo KIND, usando a CHAVE já cadastrada em
 *  Inteligência artificial › Tarefas da IA (nenhuma chave trafega na requisição). `null` se não houver. */
async function resolveAiPorProvider(kind: ProviderKind, model: string): Promise<ResolvedAi | null> {
  try {
    const supabase = createAdminClient();
    const { data: provs } = await supabase
      .from("ai_providers")
      .select("id, base_url")
      .eq("kind", kind)
      .eq("active", true)
      .limit(1);
    const prov = provs?.[0];
    if (!prov) {
      const envCfg = doEnv("chat"); // fallback: env, se o kind bater
      return envCfg && envCfg.kind === kind ? { ...envCfg, model } : null;
    }
    const { data: chave } = await supabase
      .from("ai_provider_keys")
      .select("api_key_enc")
      .eq("provider_id", prov.id)
      .maybeSingle();
    const apiKey = tryDecryptSecret(chave?.api_key_enc);
    if (!apiKey) return null;
    return { kind, model, apiKey, baseUrl: prov.base_url ?? undefined, origem: "banco" };
  } catch {
    return null;
  }
}

type LlmEscolhido = { provider?: string | null; model?: string | null } | null | undefined;

/**
 * Config de um provider+model ESCOLHIDO na requisição (override); sem override
 * válido, a da finalidade. Exposta para quem precisa saber o provedor ANTES de
 * montar a chamada (a leitura de documentos muda de caminho quando o provedor
 * não tem visão). `null` = nada configurado para a finalidade.
 */
export async function configEscolhida(
  llm: LlmEscolhido,
  purpose: Purpose = "chat",
  base = "",
): Promise<ResolvedAi | null> {
  const kind = String(llm?.provider ?? "").toLowerCase();
  const model = String(llm?.model ?? "").trim();
  const kinds: readonly string[] = ["anthropic", "openai", "google", "maritaca"];
  if (model && kinds.includes(kind)) {
    const cfg = await resolveAiPorProvider(kind as ProviderKind, model);
    if (cfg) return cfg;
  }
  return resolveAi(purpose, base); // sem override → config da base (ou padrão)
}

/** Modelo já resolvido, com o consumo registrado na finalidade certa. */
export function languageModelDe(cfg: ResolvedAi, purpose: Purpose, meta?: UsageMeta) {
  return montarModelo(cfg, purpose, meta);
}

/** Modelo de um provider+model ESCOLHIDO na requisição (override). Cai no padrão
 *  da finalidade (`chat`, se não informada) quando o provider não é válido/configurado. */
export async function languageModelEscolhido(
  llm: LlmEscolhido,
  meta?: UsageMeta,
  base = "",
  purpose: Purpose = "chat",
) {
  const cfg = await configEscolhida(llm, purpose, base);
  if (!cfg) {
    throw new Error(
      "Nenhuma IA configurada para esta finalidade. Cadastre uma conta em Inteligência artificial › Contas de IA, ou defina AI_API_KEY.",
    );
  }
  return languageModelDe(cfg, purpose, meta);
}

/**
 * Modelo de embeddings.
 *
 * `dimensions: 1536` é obrigatório em tudo que não seja o
 * `text-embedding-3-small`: a coluna `chunks.embedding` é `vector(1536)`, e um
 * vetor de outro tamanho seria recusado pelo Postgres — a gravação falharia
 * artigo por artigo, sem causa óbvia no log.
 */
export async function embeddingModel() {
  const cfg = await resolveAi("embedding");
  if (!cfg) {
    throw new Error(
      "Nenhum provedor de embeddings configurado. Cadastre em Inteligência artificial › Tarefas da IA, ou defina EMBEDDING_API_KEY.",
    );
  }
  const opts = { apiKey: cfg.apiKey, ...(cfg.baseUrl ? { baseURL: cfg.baseUrl } : {}) };
  const base =
    cfg.kind === "google"
      ? createGoogleGenerativeAI(opts).textEmbeddingModel(cfg.model)
      : createOpenAI(opts).textEmbeddingModel(cfg.model);
  return wrapEmbeddingModel({ model: base, middleware: embMiddleware(cfg) });
}

/**
 * Opções de provedor a passar em `embed`/`embedMany` junto do modelo.
 *
 * A dimensão NÃO faz parte do modelo neste SDK — vai na chamada. E ela é
 * obrigatória em tudo que não seja `text-embedding-3-small`: a coluna
 * `chunks.embedding` é `vector(1536)`, e um vetor de outro tamanho seria
 * recusado pelo Postgres, falhando artigo por artigo sem causa óbvia no log.
 */
export async function embeddingCallOptions(): Promise<
  Record<string, Record<string, number>> | undefined
> {
  const cfg = await resolveAi("embedding");
  if (!cfg || !precisaDimensoes(cfg.model)) return undefined;
  // Cada provedor nomeia o parâmetro do seu jeito: OpenAI usa `dimensions`,
  // Google usa `outputDimensionality`.
  return cfg.kind === "google"
    ? { google: { outputDimensionality: EMBEDDING_DIM } }
    : { openai: { dimensions: EMBEDDING_DIM } };
}
