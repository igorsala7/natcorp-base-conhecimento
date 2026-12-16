import { z } from "zod";
import type { TrackFields } from "@/lib/tracking/resolve";
import type { IdentityField, LoopConfig, ToolParam } from "./tools";
import { applyDateMask } from "./mask";
import { ajustarParaFuturo } from "./data-futura";

/** Identidade confiável, decifrada do token (nunca vinda do modelo). */
export type Identity = Partial<Record<IdentityField, string>>;

/**
 * O nome do parâmetro COMO O MODELO O VÊ.
 *
 * O cadastro guarda o nome que a API espera, e nem todo nome de API é aceito
 * como chave de propriedade num schema de ferramenta: a Anthropic exige
 * `^[a-zA-Z0-9_.-]{1,64}$` e recusa a requisição INTEIRA quando um caractere
 * escapa — foi o que derrubou o turno em 12/08/2026, quando as ferramentas do
 * Microsoft Graph (`$top`, `$search`, OData) enfim entraram no catálogo:
 *
 *   tools.5.custom.input_schema.properties: Property keys should match pattern
 *
 * Renomear no cadastro não serve: `top` não é `$top` para o Graph, e a chamada
 * sairia sem o parâmetro. Então traduzimos na fronteira — o modelo vê `top`, o
 * executor manda `$top` — e o cadastro continua descrevendo a API de verdade.
 */
export function chaveDoModelo(nome: string): string {
  const limpo = String(nome ?? "").replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 64);
  // Sobrou vazio (nome só de símbolos) ou começou por caractere que confunde:
  // um nome qualquer é melhor que uma requisição recusada.
  return limpo.replace(/^[._-]+/, "") || "param";
}

/**
 * O `p_base` que vai para as APIs do cliente. A HOMOLOGAÇÃO manda `<OWNER>-DEV` (ex.: `INCOR-DEV`), para o token cair
 * na base `-dev` do chatbot (`bases_do_codigo` casa o código inteiro) e ser assinado com a chave de rastreio dela; as
 * APIs ORDS do cliente, porém, esperam o nome do owner (`INCOR`). Decisão de 14/12/2026, ver
 * docs/implantacao-chatbot-bases-clientes.md. Fora o sufixo, o valor passa como veio.
 */
export function baseDoCliente(pBase: string | undefined): string | undefined {
  return pBase == null ? pBase : String(pBase).replace(/-dev$/i, "");
}

/** Mapeia a identidade decifrada do token (p_*) para os campos do motor. */
export function identityFromTrack(t: TrackFields): Identity {
  return {
    usuario: t.p_usuario,
    cod_empresa: t.p_empresa,
    matricula: t.p_matricula,
    perfil: t.p_perfil,
    portal: t.p_portal,
    base: baseDoCliente(t.p_base),
    // Painel do Candidato. Já existia como campo de identidade resolvido no
    // LOGIN (ORDS); agora também chega pelo token, que é a única fonte quando
    // não há matrícula para o login resolver.
    cod_candidato: t.p_cod_candidato,
  };
}

/**
 * Schema Zod SÓ com os parâmetros que a IA preenche (origem = 'modelo').
 * É o `inputSchema` da tool no AI SDK — o modelo nunca vê os de identidade/fixo.
 *
 * Com `loop`, o parâmetro mensal (`loop.param`) é OMITIDO do schema e trocado
 * por dois campos de período (`loop.from` obrigatório, `loop.to` opcional): o
 * modelo informa o intervalo e o servidor itera mês a mês (ver `loop.ts`).
 */
export function buildModelSchema(
  params: ToolParam[],
  loop?: LoopConfig | null,
): z.ZodObject<Record<string, z.ZodTypeAny>> {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const p of params) {
    if (p.origem !== "modelo" && p.origem !== "pessoa") continue;
    if (loop?.unit === "month" && p.nome === loop.param) continue; // o servidor preenche por mês
    // `pessoa`: a IA informa a MATRÍCULA-ALVO (quem consultar); vazio = o próprio usuário.
    // Sempre opcional; o guard escopo_pessoa libera conforme o painel (PO/PG/PC).
    if (p.origem === "pessoa") {
      // A EMPRESA do alvo também é `pessoa` (ver `ehPessoaEmpresa`): a descrição
      // fixa de matrícula, aplicada a ela, mandava o modelo pôr uma matrícula no
      // campo de empresa.
      if (ehPessoaEmpresa(p)) {
        shape[chaveDoModelo(p.nome)] = z
          .string()
          .describe(
            (p.descricao ? p.descricao + " " : "") +
              "Código da EMPRESA do colaborador-alvo — a MESMA linha de onde veio a matrícula (empresa + matrícula " +
              "identificam a pessoa; a mesma matrícula existe em empresas diferentes). Obrigatório quando informar a " +
              "matrícula de OUTRA pessoa. Deixe VAZIO junto com a matrícula para o PRÓPRIO usuário.",
          )
          .optional();
        continue;
      }
      const descBase =
        (p.descricao ? p.descricao + " " : "") +
        "Matrícula do COLABORADOR-ALVO da consulta — de QUEM o usuário quer ver. Deixe VAZIO para o PRÓPRIO usuário " +
        "logado. O sistema libera conforme o painel: Operador vê qualquer um; Gestor, só a equipe; Colaborador, só a si." +
        (params.some(ehPessoaEmpresa) ? " Informe também a EMPRESA dessa pessoa." : "");
      // Batching: se a matrícula-alvo TAMBÉM é o parâmetro de loop, a IA passa VÁRIAS numa
      // lista (uma consulta por colaborador, resultados juntados) — em vez de N chamadas.
      shape[chaveDoModelo(p.nome)] =
        loop?.unit === "values" && p.nome === loop.param
          ? z
              .array(z.string())
              .describe(
                descBase +
                  " Passe VÁRIAS matrículas numa lista quando o usuário pedir mais de um colaborador (ex.: uma lista inteira) " +
                  "— NÃO chame a ferramenta várias vezes; o sistema consulta cada matrícula e junta os resultados.",
              )
              .optional()
          : z.string().describe(descBase + " Informe uma matrícula por vez.").optional();
      continue;
    }
    let campo: z.ZodTypeAny;
    switch (p.tipo) {
      case "number":
        campo = z.number();
        break;
      case "boolean":
        campo = z.boolean();
        break;
      case "enum":
        campo =
          p.opcoes && p.opcoes.length > 0
            ? z.enum(p.opcoes as [string, ...string[]])
            : z.string();
        break;
      case "date":
        campo = z.string().describe(p.descricao || "Data no formato ISO (YYYY-MM-DD).");
        break;
      default:
        campo = z.string();
    }
    if (p.descricao && p.tipo !== "date") campo = campo.describe(p.descricao);
    // Loop por VALORES/BATCH: o parâmetro vira uma LISTA. `values` consulta um a um;
    // `batch` manda em lotes (a API aceita lista) — nos dois o modelo passa TODOS os valores.
    if ((loop?.unit === "values" || loop?.unit === "batch") && p.nome === loop.param) {
      campo = z
        .array(campo)
        .describe(
          (p.descricao ? p.descricao + " " : "") +
            (loop.unit === "batch"
              ? "Passe TODOS os valores numa lista (não divida você mesmo) — o sistema envia em lotes e junta os resultados."
              : "Passe UM valor, ou VÁRIOS numa lista se o usuário pedir mais de um — o sistema consulta cada um e junta os resultados."),
        );
    }
    shape[chaveDoModelo(p.nome)] = p.obrigatorio ? campo : campo.optional();
  }
  if (loop?.unit === "month") {
    shape[chaveDoModelo(loop.from!)] = z
      .string()
      .describe(
        `Início do período em ISO AAAA-MM. Para um ÚNICO mês, informe só este. Para um intervalo (ex.: o ano todo, ou abril a setembro), informe também ${loop.to}.`,
      );
    shape[chaveDoModelo(loop.to!)] = z
      .string()
      .describe(`Fim do período em ISO AAAA-MM (inclusive). Omita para consultar um único mês (${loop.from}).`)
      .optional();
  }
  return z.object(shape);
}

/** Parâmetro `pessoa` que carrega a EMPRESA do alvo (não a matrícula). */
export function ehPessoaEmpresa(p: ToolParam): boolean {
  return p.origem === "pessoa" && p.campoIdentidade === "cod_empresa";
}

const preenchido = (v: unknown) => v != null && String(v).trim() !== "";

/** A matrícula-alvo que o MODELO informou, se diferente da do usuário. */
function matriculaDeOutro(params: ToolParam[], modelArgs: Record<string, unknown>, identity: Identity): string | null {
  const pm = params.find((x) => x.origem === "pessoa" && !ehPessoaEmpresa(x));
  if (!pm) return null;
  const v = modelArgs[chaveDoModelo(pm.nome)];
  const lista = Array.isArray(v) ? v : [v];
  const own = String(identity.matricula ?? "").trim();
  const outro = lista.find((x) => preenchido(x) && String(x).trim() !== own);
  return outro != null ? String(outro).trim() : null;
}

/**
 * EMPRESA DE OUTRO SEM MATRÍCULA — o espelho da exceção abaixo.
 *
 * QA de 16/12/2026 (turno 6): "quem está de férias na W3haus" chamou
 * `consultar_ferias {empresa: 27}` sem matrícula. A matrícula vazia caía na de
 * QUEM PERGUNTA, a API devolveu as férias dele (nenhuma em dezembro) e a
 * resposta foi "ninguém de férias na empresa" — afirmação sobre 195 pessoas
 * tirada da consulta de uma. Ferramenta de pessoa não lista empresa: recusa e
 * diz por quê.
 */
export function mensagemEmpresaSemMatricula(
  params: ToolParam[],
  modelArgs: Record<string, unknown>,
  identity: Identity,
): string | null {
  const pE = params.find(ehPessoaEmpresa);
  const pM = params.find((x) => x.origem === "pessoa" && !ehPessoaEmpresa(x));
  if (!pE || !pM) return null;
  const emp = modelArgs[chaveDoModelo(pE.nome)];
  const mat = modelArgs[chaveDoModelo(pM.nome)];
  const temMat = Array.isArray(mat) ? mat.some(preenchido) : preenchido(mat);
  if (!preenchido(emp) || temMat) return null;
  // Sem matrícula na identidade não há recaída na pessoa logada: a API decide.
  if (!preenchido(identity.matricula)) return null;
  if (String(emp).trim() === String(identity.cod_empresa ?? "").trim()) return null;
  return (
    `Esta ferramenta consulta PESSOAS por matrícula. Com a empresa ${String(emp).trim()} e SEM matrícula ela não lista a ` +
    "empresa: traria só os dados de quem está perguntando. Se o pedido é sobre pessoas específicas, informe as " +
    "matrículas (com a empresa de cada uma). Se é sobre a EMPRESA INTEIRA (ex.: quem está de férias no mês), esta " +
    "consulta não cobre: diga isso ao usuário com clareza e NÃO conclua que 'ninguém' está — ofereça o que dá para " +
    "responder com exatidão (ex.: quem está com situação 'Férias' HOJE, pela lista de colaboradores da empresa)."
  );
}

/**
 * Valor de um parâmetro `pessoa`: o do MODELO se veio; senão o da IDENTIDADE.
 *
 * EXCEÇÃO, e é o conserto do QA de 15/12/2026: a EMPRESA não cai na do usuário
 * quando a matrícula é de OUTRA pessoa. "Empresa do usuário + matrícula do
 * alvo" é um par que existe — e é de outra pessoa (o Filipe 27/47 virou 1/47).
 * Melhor recusar e o modelo informar a empresa do que trazer dado verdadeiro da
 * pessoa errada.
 */
function valorPessoa(p: ToolParam, params: ToolParam[], modelArgs: Record<string, unknown>, identity: Identity): unknown {
  const alvo = modelArgs[chaveDoModelo(p.nome)];
  if (preenchido(alvo)) return alvo;
  if (!ehPessoaEmpresa(p)) {
    const recusa = mensagemEmpresaSemMatricula(params, modelArgs, identity);
    if (recusa) throw new Error(recusa);
  }
  if (ehPessoaEmpresa(p)) {
    const outro = matriculaDeOutro(params, modelArgs, identity);
    if (outro != null)
      throw new Error(
        `Informe a EMPRESA do colaborador de matrícula ${outro} (parâmetro ${chaveDoModelo(p.nome)}): a mesma matrícula ` +
          "existe em empresas diferentes. Use a empresa da linha de onde veio a matrícula; se não souber, consulte o cadastro.",
      );
  }
  return identity[p.campoIdentidade ?? "matricula"];
}

/**
 * QUEM a chamada vai consultar, resolvido EXATAMENTE como `resolveParams` faz.
 * É isto que os guards de escopo conferem: conferir os argumentos crus deixaria
 * passar o que o servidor completa depois (a empresa da identidade, p.ex.).
 * Devolve `null` no campo que não existir na ferramenta.
 */
export function alvoDaConsulta(
  params: ToolParam[],
  modelArgs: Record<string, unknown>,
  identity: Identity,
): { empresa: string | null; matricula: string | null } {
  const texto = (v: unknown) => (preenchido(v) ? String(v).trim() : null);
  const pM = params.find((x) => (x.origem === "pessoa" && !ehPessoaEmpresa(x)) || (x.origem !== "pessoa" && x.campoIdentidade === "matricula"));
  const pE = params.find((x) => ehPessoaEmpresa(x) || (x.origem !== "pessoa" && x.campoIdentidade === "cod_empresa"));
  const val = (p: ToolParam | undefined): string | null => {
    if (!p) return null;
    if (p.origem === "identidade") return texto(p.campoIdentidade ? identity[p.campoIdentidade] : undefined);
    if (p.origem === "pessoa") {
      try {
        return texto(valorPessoa(p, params, modelArgs, identity));
      } catch {
        return null; // a requisição também não sai (resolveParams lança)
      }
    }
    return texto(modelArgs[chaveDoModelo(p.nome)]);
  };
  return { empresa: val(pE), matricula: val(pM) };
}

export type ResolvedBuckets = {
  path: Record<string, string>;
  query: Record<string, string>;
  header: Record<string, string>;
  body: Record<string, unknown>;
};

/**
 * Resolve os valores finais de cada parâmetro por ORIGEM e distribui por LOCAL.
 * - identidade → do token (obrigatório e ausente = erro, não chuta);
 * - fixo       → o valor cadastrado;
 * - credencial → um campo do segredo da credencial (ex.: session_key);
 * - modelo     → o que a IA extraiu.
 * Datas recebem a máscara da API.
 */
export function resolveParams(
  params: ToolParam[],
  modelArgs: Record<string, unknown>,
  identity: Identity,
  credentialSecret?: Record<string, string>,
): ResolvedBuckets {
  const buckets: ResolvedBuckets = { path: {}, query: {}, header: {}, body: {} };

  for (const p of params) {
    let raw: unknown;
    if (p.origem === "identidade") raw = p.campoIdentidade ? identity[p.campoIdentidade] : undefined;
    else if (p.origem === "fixo") raw = p.valorFixo ?? undefined;
    else if (p.origem === "credencial") raw = p.campoCredencial ? credentialSecret?.[p.campoCredencial] : undefined;
    else if (p.origem === "pessoa") raw = valorPessoa(p, params, modelArgs, identity);
    else raw = modelArgs[chaveDoModelo(p.nome)];

    if (raw === undefined || raw === null || raw === "") {
      if (p.obrigatorio) throw new Error(mensagemParametroAusente(p));
      continue;
    }

    // `none`: a IA preenche (fica em modelArgs, para guards), mas não vai na requisição.
    if (p.local === "none") continue;

    let val: string | number | boolean = raw as string | number | boolean;
    if (p.tipo === "date" && typeof val === "string") {
      // ANTES da máscara: o ajuste preserva o formato de entrada, e assim vale
      // tanto para ISO quanto para pt-BR, qualquer que seja a máscara da API.
      if (p.futuro) val = ajustarParaFuturo(val);
      if (p.mascara) val = applyDateMask(val, p.mascara);
    }
    // P_BASE e P_PAINEL SEMPRE em MAIÚSCULO (exigência da API ORDS) — normaliza o valor
    // qualquer que seja a origem (identidade/token, fixo ou modelo) antes da requisição.
    if (typeof val === "string") {
      const nomeNorm = String(p.nome).toLowerCase().replace(/^p_/, "");
      if (nomeNorm === "base" || nomeNorm === "painel" || nomeNorm === "portal") val = val.toUpperCase();
    }

    if (p.local === "body") {
      buckets.body[p.nome] = val;
    } else {
      buckets[p.local][p.nome] = String(val);
    }
  }

  return buckets;
}

/**
 * Mensagem de parâmetro obrigatório ausente que diz DE ONDE ele deveria vir.
 *
 * Antes dizia só o nome ("Parâmetro obrigatório ausente: key"), e o nome do
 * parâmetro raramente é o nome do campo que falta: `key` vem de `session_key`
 * da credencial da base. Diagnosticar exigia abrir o cadastro da ferramenta,
 * ler a origem do parâmetro, descobrir o campo e só então conferir a
 * credencial — para cada base nova, toda vez.
 *
 * A mensagem chega ao log de execução e à resposta da ferramenta, então ela é
 * o que alguém lê primeiro. Dizer o campo e a tela encurta a investigação
 * inteira para uma frase.
 */
export function mensagemParametroAusente(p: ToolParam): string {
  const base = `Parâmetro obrigatório ausente: ${p.nome}`;
  if (p.origem === "credencial") {
    const campo = p.campoCredencial ? `"${p.campoCredencial}"` : "(campo não definido na ferramenta)";
    return (
      `${base}. Ele vem do campo ${campo} da credencial desta base, que está em branco. ` +
      `Preencha em Integrações › Bases / Clientes › editar a credencial.`
    );
  }
  if (p.origem === "identidade") {
    const campo = p.campoIdentidade ? `"${p.campoIdentidade}"` : "(campo não definido na ferramenta)";
    return (
      `${base}. Ele vem de ${campo} no token de rastreio, que não chegou nesta conversa. ` +
      `Confira o bloco que gera o token no painel.`
    );
  }
  if (p.origem === "fixo") {
    return `${base}. É um valor fixo e o cadastro da ferramenta está com ele em branco.`;
  }
  if (p.origem === "pessoa") {
    return `${base}. Nem o pedido informou a matrícula-alvo, nem o token de rastreio trouxe a do usuário.`;
  }
  return `${base}. O modelo não informou este parâmetro no pedido.`;
}
