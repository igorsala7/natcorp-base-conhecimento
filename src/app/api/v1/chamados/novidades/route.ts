/**
 * RETORNOS NOVOS NOS CHAMADOS INTERNOS — o aviso do widget (18/12/2026).
 *
 * O widget chama DEPOIS de montar (nunca no caminho do `/api/v1/config`, que roda a cada navegação do APEX e
 * seguraria a abertura da bolha). Quem é a pessoa sai do token de rastreio; a contagem sai do Oracle
 * (`<BASE>.PKG_IA_CHAMADO.novidades`, pela ferramenta `chamado_novidades`, que o modelo não enxerga).
 *
 * Cache de 60 s por pessoa: trocar de página no APEX não refaz a consulta. Base sem a ferramenta, sem token ou com
 * falha → `{ total: 0 }` (o aviso simplesmente não aparece; nunca quebra o widget).
 */
import type { NextRequest } from "next/server";
import { corsHeaders, originAllowed, resolveWidgetKey, extractKey, clientIp, rateLimitOk } from "@/lib/widget/auth";
import { decodeTrackDetalhado } from "@/lib/tracking/resolve";
import { loadBaseContext, loadCredentialSecret } from "@/lib/integrations/resolve";
import { identityFromTrack } from "@/lib/integrations/tool-builder";
import { executeTool } from "@/lib/integrations/executor";
import { lerNovidades, VAZIO, type Novidades } from "@/lib/widget/chamado-novidades";

export const runtime = "nodejs";

const TTL_MS = 60_000;
const cache = new Map<string, { valor: Novidades; expira: number }>();

export async function OPTIONS(req: NextRequest) {
  return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}

export async function GET(req: NextRequest) {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin);
  const json = (b: unknown, status = 200) => Response.json(b, { status, headers: cors });
  const key = await resolveWidgetKey(extractKey(req));
  if (!key) return json({ error: "Chave inválida." }, 401);
  if (!originAllowed(key.allowed_origins, origin)) return json({ error: "Origem não autorizada." }, 403);

  const track = req.nextUrl.searchParams.get("track");
  if (!track) return json(VAZIO);
  const { campos, motivo } = await decodeTrackDetalhado(key.space_id, track);
  const baseCode = String(campos.p_base ?? "").trim();
  const quem = String(campos.p_usuario ?? campos.p_matricula ?? "").trim();
  if (motivo || !baseCode || !quem) return json(VAZIO);
  if (!(await rateLimitOk(key.id, clientIp(req), key.rate_limit, `${baseCode}:${quem}`))) return json(VAZIO);

  const k = `${baseCode}|${campos.p_empresa ?? ""}|${campos.p_matricula ?? ""}`.toLowerCase();
  const hit = cache.get(k);
  if (hit && hit.expira > Date.now()) return json(hit.valor);

  let valor = VAZIO;
  try {
    const ctx = await loadBaseContext(baseCode);
    const bt = ctx?.tools.find((t) => t.tool.key === "chamado_novidades");
    if (bt?.baseUrl) {
      const credential = bt.credentialId ? await loadCredentialSecret(bt.credentialId) : null;
      const r = await executeTool({ tool: bt.tool, baseUrl: bt.baseUrl, credential, modelArgs: {}, identity: identityFromTrack(campos) });
      if (r.ok) valor = lerNovidades(r.data);
    }
  } catch {
    valor = VAZIO;
  }
  cache.set(k, { valor, expira: Date.now() + TTL_MS });
  return json(valor);
}
