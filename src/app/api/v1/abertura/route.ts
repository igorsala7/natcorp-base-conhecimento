/**
 * A ABERTURA COMPLETA do widget, com os atalhos de AÇÃO (18/12/2026).
 *
 * `/api/v1/config` já devolve a abertura por público, mas só com perguntas: ele roda a cada navegação do APEX
 * e não pode esperar o Oracle. O widget chama ESTA rota depois de montar e, se a pessoa ainda não escreveu
 * nada, troca os atalhos pelos que vêm daqui — agora com "Quero pedir férias", "Enviar um atestado",
 * "Esqueci de bater o ponto", "Abrir um chamado", cada um só para quem pode:
 *
 *   - a ferramenta precisa estar no ar para a pessoa: habilitada na base, liberada na allowlist
 *     (painel × empresa × perfil) e não negada pelo acesso parametrizado — as mesmas cercas do chat;
 *   - as requisições ainda perguntam ao Oracle se a pessoa tem o PROGRAMA da tela (`req_acesso`, a regra do
 *     menu). Sem resposta, o atalho não aparece.
 *
 * O atalho só ESCREVE a pergunta no chat. Nada é gravado sem o cartão "Confirmar e enviar".
 * Cache de 5 min por pessoa. Qualquer falha devolve a abertura sem ações — nunca quebra o widget.
 */
import type { NextRequest } from "next/server";
import { corsHeaders, originAllowed, resolveWidgetKey, extractKey, clientIp, rateLimitOk } from "@/lib/widget/auth";
import { decodeTrackDetalhado } from "@/lib/tracking/resolve";
import { loadBaseContext, loadCredentialSecret } from "@/lib/integrations/resolve";
import { identityFromTrack } from "@/lib/integrations/params";
import { executeTool, type RuntimeTool } from "@/lib/integrations/executor";
import { acessoFerramenta } from "@/lib/integrations/gating";
import { montarContextoDeAcesso } from "@/lib/integrations/acesso-contexto";
import { montarAbertura, publicoDaAbertura, type Abertura } from "@/lib/widget/abertura";
import {
  acoesLiberadas,
  lerAcessoTelas,
  FERRAMENTAS_DE_ACAO,
  FERRAMENTAS_DE_REQUISICAO,
  type AcessoTelas,
} from "@/lib/widget/abertura-acoes";

export const runtime = "nodejs";

const TTL_MS = 5 * 60_000;
const TEMPO_ORACLE_MS = 6_000;
const cache = new Map<string, { valor: Abertura; expira: number }>();

export async function OPTIONS(req: NextRequest) {
  return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}

/** A consulta `req_acesso`, montada a partir de uma ferramenta de requisição da base (mesma URL e credencial). */
function ferramentaDeAcesso(modelo: RuntimeTool): RuntimeTool {
  return {
    ...modelo,
    key: "requisicao_acesso",
    method: "GET",
    path_template: "/chatbot/consultas/v1/req_acesso",
    params: [
      { nome: "key", tipo: "string", local: "query", origem: "credencial", campoCredencial: "session_key", obrigatorio: true, descricao: "" },
      { nome: "p_painel", tipo: "string", local: "query", origem: "identidade", campoIdentidade: "portal", obrigatorio: true, descricao: "" },
      { nome: "p_usuario", tipo: "string", local: "query", origem: "identidade", campoIdentidade: "usuario", obrigatorio: true, descricao: "" },
    ] as RuntimeTool["params"],
    guard: null,
    loop: null,
    cache_ttl: null,
    body_template: null,
    body_mode: null,
    acao_em_lista: null,
  };
}

export async function GET(req: NextRequest) {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin);
  const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { ...cors, "Cache-Control": "no-store" } });
  const key = await resolveWidgetKey(extractKey(req));
  if (!key) return json({ error: "Chave inválida." }, 401);
  if (!originAllowed(key.allowed_origins, origin)) return json({ error: "Origem não autorizada." }, 403);

  const track = req.nextUrl.searchParams.get("track");
  if (!track) return json({ abertura: null });
  const { campos, motivo } = await decodeTrackDetalhado(key.space_id, track);
  const baseCode = String(campos.p_base ?? "").trim();
  if (motivo || !baseCode) return json({ abertura: null });

  const publico = publicoDaAbertura({ painel: campos.p_portal, matricula: campos.p_matricula, codCandidato: campos.p_cod_candidato });
  const configuradas = ((key.config ?? {}) as Record<string, unknown>).suggestions;
  // Só colaborador e gestor têm atalho de ação; os demais recebem a mesma abertura do bootstrap.
  if (publico !== "colaborador" && publico !== "gestor") {
    return json({ abertura: montarAbertura({ publico, base: baseCode, configuradas }) });
  }

  const quem = String(campos.p_usuario ?? campos.p_matricula ?? "").trim();
  if (!quem || !(await rateLimitOk(key.id, clientIp(req), key.rate_limit, `${baseCode}:${quem}`))) {
    return json({ abertura: null });
  }

  const k = [baseCode, campos.p_portal, campos.p_usuario, campos.p_empresa, campos.p_matricula, campos.p_perfil]
    .map((x) => String(x ?? "").trim().toLowerCase())
    .join("|");
  const hit = cache.get(k);
  if (hit && hit.expira > Date.now()) return json({ abertura: hit.valor });

  let liberadas = new Set<string>();
  let telas: AcessoTelas | null = null;
  try {
    const ctx = await loadBaseContext(baseCode);
    const candidatas = (ctx?.tools ?? []).filter((t) => FERRAMENTAS_DE_ACAO.includes(t.tool.key));
    if (candidatas.length) {
      const identidade = identityFromTrack(campos);
      const operador = String(campos.p_portal ?? "").trim().toUpperCase() === "PO";
      const acesso = await montarContextoDeAcesso(baseCode, {
        painel: campos.p_portal ?? null,
        perfil: campos.p_perfil ?? null,
        usuario: campos.p_usuario ?? null,
      });
      const noAr = candidatas.filter(
        (t) =>
          acessoFerramenta(
            { portais: t.portais, empresas: t.empresas, perfis: t.perfis },
            { portal: campos.p_portal, empresa: campos.p_empresa, perfil: campos.p_perfil, operador },
          ) && acesso.permite(t.tool.key, t.modules) === true,
      );
      liberadas = new Set(noAr.map((t) => t.tool.key));

      const modelo = noAr.find((t) => FERRAMENTAS_DE_REQUISICAO.includes(t.tool.key) && t.baseUrl);
      if (modelo?.baseUrl) {
        const credential = modelo.credentialId ? await loadCredentialSecret(modelo.credentialId) : null;
        const r = await Promise.race([
          executeTool({ tool: ferramentaDeAcesso(modelo.tool), baseUrl: modelo.baseUrl, credential, modelArgs: {}, identity: identidade }),
          new Promise<null>((ok) => setTimeout(() => ok(null), TEMPO_ORACLE_MS)),
        ]);
        telas = r && r.ok ? lerAcessoTelas(r.data) : null;
      }
    }
  } catch {
    liberadas = new Set();
    telas = null;
  }

  const valor = montarAbertura({ publico, base: baseCode, configuradas, acoesLiberadas: acoesLiberadas(liberadas, telas) });
  cache.set(k, { valor, expira: Date.now() + TTL_MS });
  return json({ abertura: valor });
}
