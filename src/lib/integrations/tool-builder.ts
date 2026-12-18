import "server-only";
import { tool, type ToolSet } from "ai";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadBaseContext, loadCredentialSecret } from "./resolve";
import { credenciaisConectadas } from "./connect-store";
import { chavePessoal } from "./user-key";
import { avisoContaPendente, type ContaPendente } from "./conta-pendente";
import { buildModelSchema, chaveDoModelo, identityFromTrack, mensagemEmpresaSemMatricula, type Identity } from "./params";
import { anotarFeriasEmDobro } from "./ferias-dobro";
import { entidadeNomeada } from "@/lib/chat/fatos-conversa";
import { anotarRecorteSituacao } from "./recorte-situacao";
import { executeTool, type ExecResult } from "./executor";
import { ORACLE_BASE_URL } from "./oracle-call";
import { extractDocumentsFromResult, type OutFile } from "./documents";
import { limparMarcacaoHtml } from "./html-values";
import { redigirCredenciais } from "./redact-fields";
import { resolveIdentity } from "./identity-resolver";
import { permissoesDoCadastro, type PermissoesCadastro } from "./permissao-salario";
import { logChamadaInterna } from "./run-log";
import { perfilAtende, acessoFerramenta } from "./gating";
import { montarContextoDeAcesso } from "./acesso-contexto";
import { analisarPedido, toolNoRecorte, type ModuleTag } from "./module-select";
import { recorteTemCobertura } from "./module-match";
import { achatarLoop, rotuloDoLoop } from "./loop-flatten";
import { injetarDatasetComRelato, type DatasetRegistry } from "@/lib/chat/datasets";
import { montarCartaoAcao, ehAcaoEmLista, type CartaoAcao } from "./acao-lista";
import { bonusDeUso, aplicarAprendizado } from "./aprendizado";
import { catalogoCobre } from "./cobertura";
import { ordenarCandidatasPorRanking, MAX_CANDIDATAS } from "./cobertura-prompt";

/** Consulta genérica ao banco: sobrevive ao "catálogo não cobre" em pedido de dado. */
const SQL_GENERICO = new Set(["consultar_sql", "sql_catalogo"]);
import { conferirTitular, avisoDivergencia } from "@/lib/chat/titular";
import { ehParamDePessoa, temProcedencia, recusaSemProcedencia, tipoDeCodigoEstrutura, temProcedenciaEstrutura, recusaSemProcedenciaEstrutura } from "@/lib/chat/procedencia";
import { registrarUsoTool, vizinhosDeUso } from "./tool-catalog";
import { deveTentarDeNovo, ehFalhaDeEspera, recadoDeFalhaDeEspera } from "./retry-policy";
import { buscaPorIdentificador, pareceVazio, recadoDeVazio, vizinhasDeModulo } from "./resultado-vazio";
import { runGuard, runGuards, nomesDoGuard, empresaPedidaPeloModelo, empresaLiberadaOperador } from "./guards";
import { semRemuneracao, semSalario } from "./remuneracao";
import { escopoDoPainel, aplicarEscopoParams, loopSobEscopo, filtrarProprioDosResultados } from "./panel-scope";
import { ehCandidato } from "@/lib/chat/tipo-acesso";
import { type InfoSelecao, type RankingSelecao, selecionarTopK, dependenciasCitadas, dependenciasEstruturais, pedeContagem, TOOL_CONTAGEM, forcaLexical, podeCortarTudoPorSemDados, type CorteDesempate } from "./tool-narrow";
import { buildConfirmDeps } from "./confirmations";
import { recortarMeusDados, blocoAssinatura, type MeusDados } from "@/lib/chat/meus-dados";

/** Teto de ferramentas expostas ao modelo por turno (2º estágio do roteamento). Mantém
 *  o payload enxuto e a escolha precisa mesmo com módulos gordos. Ver tool-narrow.ts. */
// 12 → 6. O teto sozinho nunca valeu (essenciais, resgate lexical e
// dependências entram FORA dele, e a mediana era 11 com máximo de 27); o que
// torna 6 viável é o aprendizado por uso, que reordena as candidatas pela
// experiência antes do corte — ver aprendizado.ts.
const MAX_TOOLS_MODELO = 6;
const MAX_TOOLS_COMPOSTO = 18; // COMPOSTO (multi-intenção): teto maior p/ caber as co-intenções
/**
 * O teto que a folga de dependência NÃO pode ultrapassar.
 *
 * A folga existe para que uma ferramenta puxada por dependência não empurre para
 * fora quem a puxou. Mas sem um limite duro ela reabre o problema que o corte
 * veio resolver: medido antes, um "teto de 6" chegava a 27 ferramentas por soma
 * de dependências, e é aí que a lista de tools passa a custar mais que a
 * resposta.
 */
const TETO_DURO_TOOLS = 12;
/** Ferramenta que devolve a lotação/vínculo do próprio usuário. */
const TOOL_MEUS_DADOS = "meus_dados";
/** 15 min: dado cadastral muda raramente, e o custo de errar para menos é uma
 *  chamada de 50ms. Independe do `cache_ttl` da ferramenta, que serve ao modelo. */
const TTL_MEUS_DADOS = 900;
import { getCachedExecMeta, cacheArgsKey, filtrarPorTermo, dedupItems, buscaNoServidor } from "./tool-cache";
import { expandirMeses, expandirValores } from "./loop";
import { logToolRun } from "./run-log";
import { consolidarChamadas, type ChamadaHttp } from "./curl-step";
import { idDaChamada } from "@/lib/chat/tool-trace";
import { aplicarTetoTools } from "./teto-tools";
import { faltaPeriodoNaChamada, respostaFaltaPeriodo } from "@/lib/chat/periodo";
import { sanitizarBody } from "./run-log-sanitize";

export { identityFromTrack, avisoContaPendente, type ContaPendente };

export type IntegrationBundle = {
  tools: ToolSet;
  /** Nota de uso das ferramentas + especialidades (seção "Uso das Ferramentas"). */
  capabilities: string;
  /** Prompt do agente ativo (ex.: Nati) — vira a seção "Especialização". */
  agentPrompt: string;
  /** Nome do agente que virou persona (para diagnóstico/log). `null` se nenhum. */
  agentName?: string | null;
  /** Chaves marcadas como ESSENCIAIS (`always_include`) — sobrevivem até ao modo
   *  relatório, onde o resto das integrações é cortado. São a origem canônica de
   *  cadastro (colaborador, empresa, filial): sem elas, "quem são essas pessoas?"
   *  vira uma pergunta sem resposta possível. */
  essenciais?: string[];
  /** NENHUMA ferramenta do turno casou bem com o pedido (topo abaixo do piso absoluto).
   *  O assunto pode simplesmente não ter ferramenta — o modelo precisa saber disso em
   *  vez de apresentar o resultado de uma tool fraca como se fosse a resposta. */
  selecaoFraca?: { topSim: number; keys: string[] } | null;
  /** Assuntos que o classificador reconheceu na pergunta ("FÉRIAS", "PAGAMENTO"…).
   *  Dois ou mais = pedido com mais de uma parte — ver `pedidoComposto`. */
  modulos?: string[];
  /** Lotação/vínculo do PRÓPRIO usuário, já consultados (ver `meus-dados.ts`).
   *  Poupa um passo do laço agêntico nas perguntas sobre ele mesmo. */
  meusDados?: MeusDados;
  /** Ferramentas de conta pessoal cortadas do turno e por quê. Vira aviso no
   *  prompt e, no widget, o botão "Conectar conta". */
  precisaConectar?: ContaPendente[];
  /** Usuário BLOQUEADO ou sem cadastro no cadastro de usuários (USUARIO_ORACLE): a rota encerra o
   *  turno com este texto, sem modelo — ver `permissao-salario.ts`. */
  acessoNegado?: string;
  /**
   * O classificador leu a pergunta como pedido de DADO (`analisarPedido`).
   * `undefined` quando a análise não rodou. Alimenta a trava de resposta com
   * dado sem consulta (`dados-sem-fonte.ts`).
   */
  precisaDados?: boolean;
  /**
   * Parâmetros CRUS das ferramentas que sobraram no turno, por chave.
   *
   * `tools` é o ToolSet do AI SDK: o schema já foi montado e a obrigatoriedade
   * de cada parâmetro não é mais legível de fora. O portão de período precisa
   * saber se a API EXIGE data — a diferença entre um filtro opcional e um
   * parâmetro que o modelo é obrigado a inventar. Rebuscar o catálogo na rota
   * custaria uma consulta para uma informação que já esteve nas mãos aqui.
   */
  paramsPorTool?: Record<string, unknown>;
};

/**
 * A PERSONA de quem está falando, sem montar ferramenta nenhuma.
 *
 * Usada no atalho "o pedido não precisa de dados": ali o turno é só
 * documentação, mas o agente ainda precisa saber COM QUEM está falando — para o
 * candidato, é a persona que impede o assistente de responder como se ele já
 * fosse funcionário.
 */
async function personaDoPublico(
  candidato: boolean,
  perfil: string | undefined,
  operador: boolean,
): Promise<{ name: string; system_prompt: string | null } | null> {
  const { data: agents } = await createAdminClient()
    .from("ai_agents")
    .select("name, system_prompt, priority, requires_perfil, publico")
    .eq("active", true);
  const alvo = candidato ? "candidato" : "colaborador";
  const elegiveis = (agents ?? [])
    .filter((a) => (a.publico ?? "colaborador") === alvo || (a.publico ?? "colaborador") === "ambos")
    .filter((a) => a.system_prompt?.trim())
    .filter((a) => candidato || operador || perfilAtende(a.requires_perfil, perfil));
  return elegiveis.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))[0] ?? null;
}

/**
 * Monta as tools do AI SDK para uma base: as APIs HABILITADAS que pertencem a um
 * AGENTE ATIVO (curadoria). Sem nenhum agente ativo, expõe todas as habilitadas
 * (para funcionar antes de configurar agentes).
 *
 * A IA só enxerga os parâmetros `origem=modelo` (buildModelSchema). Identidade e
 * segredos entram no `execute`, no servidor — o modelo nunca os fornece.
 */
/**
 * Roteiros que o SERVIDOR acrescenta à descrição de uma ferramenta, quando o
 * caminho certo atravessa outra ferramenta e a descrição do cadastro não diz.
 *
 * Contagem por CIDADE (QA de repetição, 16/12/2026): "quantos em Campina Grande?"
 * saiu como o total de UMA empresa (a da conversa), sem cidade nenhuma. A cidade
 * mora na filial, e as filiais de uma cidade são de várias empresas.
 */
const ROTEIRO_SERVIDOR: Record<string, string> = {
  consultar_quantidade_colaboradores:
    "POR CIDADE/LOCALIDADE: (1) chame estrutura_filiais com `cidade` e SEM empresa — devolve as filiais daquela cidade " +
    "em TODAS as empresas, cada uma com cod_empresa e cod_filial; (2) chame esta ferramenta com p_empresa = as empresas " +
    "devolvidas e agrupar=\"empresa,filial\"; (3) some SÓ os pares (empresa, filial) que vieram no passo 1. Nunca " +
    "responda cidade com o total de uma empresa. COM `agrupar`: categoria que NÃO aparece no resultado tem quantidade " +
    "ZERO (ex.: agrupado por situação só veio ATIVO → afastados = 0). Diga o zero; não diga que não dá para confirmar.",
};

/** Marca, no conjunto de ids, de que só os dados DESTE turno provam código de estrutura. */
export const SO_LINHAS_DO_TURNO = "__so_linhas_do_turno__";

export async function buildIntegrationTools(
  baseCode: string,
  identity: Identity,
  /** Coletor de ARQUIVOS retornados pelas APIs (base64) — o canal os entrega. */
  sink?: OutFile[],
  /** Metadados do turno para o log de execução (ex.: a conversa) e coletor dos
   *  CARTÕES DE AÇÃO (lista clicável — ver acao-lista.ts). */
  runMeta?: { conversationId?: string | null; cartoes?: CartaoAcao[] },
  /** Pergunta do usuário (Opção A) — habilita a análise do pedido. */
  question?: string,
  /** Assistente de tela (formAssist) ligado — habilita o gate "precisa de dados?". */
  screenAssist?: boolean,
  /** Registro de datasets do turno — para o relatório usar os dados COMPLETOS (#4). */
  datasets?: DatasetRegistry,
  /** Trace do fluxo (rastreio) — registra as decisões desta etapa passo a passo. */
  onPasso?: (passo: string, info?: Record<string, unknown>) => void,
  /** Pula a análise-LLM do pedido (`analisarPedido`) — usado em turnos de OPERAÇÃO DE
   *  TELA (coleta/sugestão de filtro) onde as tools de integração são cortadas de
   *  qualquer forma. Mantém a PERSONA e as capacidades; só evita a ida ao modelo (~1s). */
  skipAnalise?: boolean,
  /** Keys que NUNCA podem ser cortadas pelo top-K (ex.: a tool forçada pelo escopo do widget). */
  sempreIncluir?: string[],
  /**
   * EXCLUSIVO: manda SÓ as de `sempreIncluir` — sem top-K, sem essenciais, sem
   * dependências.
   *
   * `sempreIncluir` sozinho é ADITIVO: protege do corte, mas não corta o resto.
   * Quando a pessoa MARCOU a fonte no gate de seleção, mandar outras 25
   * ferramentas junto é ignorar a escolha dela e pagar ~3.000 tokens por isso
   * (medido em 13/08/2026). Use só quando a escolha foi explícita — nunca em
   * pergunta aberta, onde tirar alternativas do modelo é tirar a saída dele.
   */
  soAsForcadas?: boolean,
  /** C — similaridade SEMÂNTICA da consulta com cada tool (key→sim) neste turno. Quando
   *  presente, o TOP-K seleciona por similaridade (piso relativo) em vez de só léxico. */
  sim?: Map<string, number> | null,
  /** COMPOSTO (chavinha TOOL_COMPOSITE_RELAX + pergunta composta): afrouxa a seleção
   *  semântica (piso menor, teto maior) para não perder co-intenções no multi-tool. */
  relaxComposto?: boolean,
  /** MULTI-FACETA: uma similaridade por INTENÇÃO da pergunta (ver facets.ts). Com 2+,
   *  cada intenção garante as suas ferramentas em vez de sumir no ranking único. */
  simFacetas?: { faceta: string; sim: Map<string, number> }[] | null,
  /** Registra no turno um arquivo baixado da nuvem, como se tivesse sido anexado
   *  à mão. Ausente = a ferramenta de anexar não é oferecida.
   *
   *  Vai no FIM da lista de propósito: os parâmetros aqui são POSICIONAIS, e
   *  inserir no meio desloca todos os seguintes — os chamadores passariam
   *  `sim` onde se espera `anexarArquivo` e o compilador só reclamaria por
   *  sorte de os tipos não baterem. */
  anexarArquivo?: (arq: { filename: string; mimeType: string; bytes: Buffer }) => Promise<string>,
  /**
   * Identificadores vistos em turnos ANTERIORES desta conversa, vindos de DADOS
   * reais (nunca do texto do modelo). Sem eles, encadear era impossível: os
   * datasets morrem no fim do turno, então "quais DELES estão de férias" era
   * recusada pelo guard de procedência. Também no FIM, pelo mesmo motivo
   * posicional explicado acima.
   */
  idsAnteriores?: ReadonlySet<string>,
  /**
   * A PESSOA informou algum período nesta conversa?
   *
   * Vem pronto da rota (só ela vê a pergunta e o histórico) e serve às ferramentas
   * que EXIGEM data: quando é `false`, elas param antes de sair e pedem o período
   * com opções, em vez de o modelo inventar um intervalo. `undefined` = não
   * checar, que é o comportamento de quem chama sem saber (portal, testes).
   */
  periodoInformado?: boolean,
  /**
   * A mensagem CONTINUA a anterior (`deveReescrever().precisaContexto`)?
   *
   * Só a rota sabe: depende do histórico. Alimenta a conferência de cobertura,
   * que não pode julgar o catálogo pelo fragmento de uma elipse.
   */
  continuacao?: boolean,
  /**
   * A conversa JÁ TEVE resposta do agente? (`messages.some(role === 'assistant')`)
   *
   * Diferente de `continuacao`, que é o sinal de ELIPSE — mensagem que não se
   * entende sozinha. Este é de ESTADO: a conversa está em andamento.
   *
   * Serve a um caso só, medido em 24/08/2026: o classificador lê a mensagem
   * ISOLADA e devolve `precisaDados: false` para o que, em contexto, é a
   * repetição de um pedido que ele acabou de falhar. Fora de contexto ele tem
   * razão — "Mas você não deve buscar da tela" realmente não parece pedir dado.
   *
   * Medido em 20 dias: 183 turnos saem com `precisaDados: false`, e 144 (79%)
   * são seguimento de um turno que precisou de dados. `continuacao` NÃO serve
   * aqui — 7 dos 8 casos reais tinham `continuacao: false`, porque a mensagem é
   * conversacional ("essas informações", "esse valor"), não elíptica.
   *
   * Vem pronto da rota; só ela vê o histórico.
   */
  conversaEmAndamento?: boolean,
): Promise<IntegrationBundle> {
  // Conjuntos que já existiam antes deste turno (ver SO_LINHAS_DO_TURNO na procedência).
  const datasetsNoInicio = datasets?.list.length ?? 0;
  const ctx = await loadBaseContext(baseCode);
  if (!ctx || ctx.tools.length === 0) {
    onPasso?.("integracoes", { resultado: "sem tools", motivo: "base sem contexto ou sem ferramentas" });
    return { tools: {}, capabilities: "", agentPrompt: "" };
  }

  // DISPONIBILIDADE DE CONTA PESSOAL (Microsoft/Google).
  //
  // Ferramenta com `identity_mode: 'user'` só existe para quem CONECTOU a
  // conta. Sem o corte aqui, ela seria oferecida ao modelo, escolhida pelo
  // roteamento e só falharia na execução — ensinando o agente a prometer o que
  // não entrega, e fazendo o usuário ler "não consegui agora" como defeito em
  // vez de "falta conectar".
  //
  // O corte NÃO cabe no `loadBaseContext`: ele é cacheado por base, e conexão é
  // por pessoa — filtrar lá vazaria a disponibilidade de um usuário para outro.
  //
  // O que sai daqui NÃO morre no trace: `precisaConectar` vira aviso no prompt
  // (seção "Uso das Ferramentas") e viaja no bundle até o widget, que oferece o
  // botão de conectar. Sem isso o modelo respondia "não tenho ferramenta de
  // e-mail" — verdade sobre o que recebeu, mentira sobre o que o sistema faz.
  const precisaConectar: ContaPendente[] = [];
  let credencialPessoal: string | null = null;
  const chavePessoa = chavePessoal({ base: baseCode, empresa: identity.cod_empresa, matricula: identity.matricula });
  if (ctx.tools.some((t) => t.tool.identity_mode === "user")) {
    const conectadas = chavePessoa
      ? await credenciaisConectadas(ctx.baseId, chavePessoa)
      : new Set<string>();
    // Guardada para as ferramentas de ARQUIVO (bytes), que não passam pelo
    // executor genérico e precisam resolver o token por conta própria.
    credencialPessoal = ctx.tools.find(
      (t) => t.tool.identity_mode === "user" && t.credentialId && conectadas.has(t.credentialId),
    )?.credentialId ?? null;
    const antes = ctx.tools.length;
    // Duas causas MUITO diferentes para o mesmo sintoma: sem credencial da base
    // é o admin que tem de agir (o usuário não tem botão que resolva); sem
    // conexão é a pessoa que resolve em dois cliques. Separar aqui é o que
    // permite ao chat dizer a coisa certa em cada caso.
    const pendentes = new Map<string, ContaPendente>();
    /** Cortadas por a BASE não ter a credencial do provedor — sem aviso, só trace. */
    const semCredencial: string[] = [];
    ctx.tools = ctx.tools.filter((t) => {
      if (t.tool.identity_mode !== "user") return true;
      if (t.credentialId && conectadas.has(t.credentialId)) return true;
      const provider = t.provedorPessoal ?? "microsoft";
      /**
       * SEM CREDENCIAL DA BASE = a ferramenta simplesmente NÃO EXISTE aqui.
       *
       * As bases-cliente foram criadas clonando a lista de ferramentas da
       * NATCORP, então herdaram as ferramentas Microsoft sem nunca ter uma
       * aplicação Azure cadastrada. O aviso de pendência então falava de
       * Microsoft em toda conversa, e o modelo virava isso em "conecte sua
       * conta" — pedindo ao usuário algo que ele não tem como fazer e que o
       * administrador nunca pediu.
       *
       * Cortar em silêncio é o comportamento certo: sem credencial não há
       * integração, e uma integração que não existe não se anuncia. Os outros
       * dois motivos continuam avisando, porque ali a ferramenta EXISTE e
       * alguém (usuário ou admin) consegue destravá-la.
       */
      if (!t.credentialId) {
        semCredencial.push(t.tool.key);
        return false;
      }
      const motivo: ContaPendente["motivo"] = !chavePessoa ? "sem_identidade" : "sem_conexao";
      const chave = `${provider}:${motivo}`;
      const acc = pendentes.get(chave) ?? { provider, motivo, tools: [] };
      if (!acc.tools.includes(t.tool.name)) acc.tools.push(t.tool.name);
      pendentes.set(chave, acc);
      return false;
    });
    if (semCredencial.length > 0) {
      onPasso?.("integracoes:sem_credencial_pessoal", { tools: semCredencial, de: antes });
    }
    if (pendentes.size > 0) {
      precisaConectar.push(...pendentes.values());
      onPasso?.("integracoes:conta_nao_conectada", {
        removidas: precisaConectar.reduce((n, p) => n + p.tools.length, 0),
        de: antes,
        pendencias: precisaConectar.map((p) => `${p.provider}: ${p.motivo}`),
      });
    }
  }

  // CANDIDATO × COLABORADOR. O painel do candidato manda portal e perfil iguais
  // aos do colaborador, então esta é a ÚNICA coisa que separa os dois — e ela
  // decide agente, escopo de dados e login. Ver `tipo-acesso.ts`.
  const candidato = ehCandidato({ matricula: identity.matricula, codCandidato: identity.cod_candidato });
  const perfilAcesso = identity.perfil;
  const portalAcesso = identity.portal;
  const operador = (portalAcesso ?? "").trim().toUpperCase() === "PO";

  /**
   * LOGIN DO ORDS DISPARADO JÁ, em paralelo com a análise do pedido.
   *
   * Os dois eram em série: análise (LLM, p50 0,9 s, p95 3,2 s) e depois o
   * login (p95 0,9 s; 6,8 s no 1º turno de uma sessão no QA de 15/12/2026). O
   * login não depende da análise — só da identidade do token e da credencial.
   * Quando a análise encerra o turno sem dados, o login fica sem uso: é uma
   * chamada a mais nesses turnos, em troca de não esperar em série nos outros.
   * O resultado é tratado mais abaixo, exatamente como antes.
   */
  const primaryCedo = ctx.tools.find((t) => t.credentialId && t.baseUrl && t.baseUrl !== ORACLE_BASE_URL);
  const loginCedo: Promise<{ cred: Awaited<ReturnType<typeof loadCredentialSecret>>; res: Awaited<ReturnType<typeof resolveIdentity>> | null } | { falha: unknown } | null> =
    primaryCedo && identity.cod_empresa && identity.matricula && !candidato
      ? (async () => {
          const cred = await loadCredentialSecret(primaryCedo.credentialId!);
          if (!cred?.secret.session_key) return { cred, res: null };
          return { cred, res: await resolveIdentity({ baseUrl: primaryCedo.baseUrl!, credential: cred, identity }) };
        })().catch((falha: unknown) => ({ falha }))
      : Promise.resolve(null);

  // MARCAS DO CADASTRO DE USUÁRIOS (bloqueado / ver salário), em paralelo com o login. Só para
  // operador e gestor: o colaborador (PC) vê os próprios dados e não precisa estar no cadastro
  // de usuários. Ver `permissao-salario.ts`.
  const painelCadastro = (portalAcesso ?? "").trim().toUpperCase();
  const permCedo: Promise<PermissoesCadastro | null | "nao_se_aplica"> =
    primaryCedo && identity.usuario && !candidato && (painelCadastro === "PO" || painelCadastro === "PG")
      ? (async () => {
          const cred = await loadCredentialSecret(primaryCedo.credentialId!);
          return permissoesDoCadastro(primaryCedo.baseUrl!, cred, String(identity.usuario));
        })().catch(() => null)
      : Promise.resolve("nao_se_aplica");

  // ANÁLISE DO PEDIDO (Opção A + gate de dados) — ANTES do login/agentes, para
  // sair cedo quando é só INTERAÇÃO DE TELA / how-to (não precisa de nada disso →
  // menos tokens e resposta mais rápida). Só classifica quando faz sentido: a base
  // usa roteamento por assunto OU o assistente de tela está ligado.
  let recorte: ModuleTag[] = [];
  let precisaDadosTurno: boolean | undefined;
  if (!skipAnalise && question?.trim() && (ctx.toolRouting || screenAssist)) {
    const tags = ctx.tools.flatMap((t) => t.modules);
    const analise = await analisarPedido(question, tags);
    precisaDadosTurno = analise.precisaDados;
    onPasso?.("integracoes:analise", {
      precisaDados: analise.precisaDados,
      modulos: analise.modulos.map((m) => (m.submodulo ? `${m.modulo}/${m.submodulo}` : m.modulo)),
    });
    /**
     * O ATALHO NÃO VALE NO MEIO DA CONVERSA.
     *
     * `precisaDados: false` devolve ZERO ferramentas. No primeiro turno isso é
     * certo: "como faço X?" é documentação. Depois que o agente já respondeu
     * com dados, a mesma classificação vira armadilha — o classificador lê a
     * mensagem isolada e não vê que ela repete um pedido que ele falhou.
     *
     * Caso real (24/08): "Quais são os 5 cargos com maiores salários?" foi
     * classificada certo, mas o funil não ofertou a ferramenta com salário.
     * As DUAS correções seguintes — "Mas você não deve buscar da tela" e "Mas
     * tem a tool que possui essas informações" — saíram com `precisaDados:
     * false` e nenhuma ferramenta. Três turnos para uma resposta.
     *
     * Não força ferramenta nenhuma: só deixa o funil normal rodar, e o modelo
     * decide se usa. O custo medido de resgatar todos é US$ 1,27 por 20 dias.
     */
    const cortarTudo = podeCortarTudoPorSemDados({
      precisaDados: analise.precisaDados,
      conversaEmAndamento: conversaEmAndamento === true,
      temForcadas: (sempreIncluir?.length ?? 0) > 0,
      pedeContagem: pedeContagem(question),
    });
    if (!analise.precisaDados && !cortarTudo && conversaEmAndamento) {
      onPasso?.("integracoes:resgate_conversa", {
        motivo: "classificador disse 'nao precisa de dados', mas a conversa ja esta em andamento",
      });
    } else if (!analise.precisaDados && !cortarTudo && pedeContagem(question)) {
      onPasso?.("integracoes:resgate_contagem", {
        motivo: "classificador disse 'nao precisa de dados', mas a pergunta pede contagem",
      });
    }
    if (cortarTudo) {
      onPasso?.("integracoes", { resultado: "sem tools", motivo: "classificador: pedido não precisa de dados (how-to/documentação)" });
      // A PERSONA sobrevive ao atalho. Sem isto, uma pergunta de documentação
      // (o caminho mais comum de um candidato) saía sem agente nenhum — e é
      // justamente a persona que diz ao modelo que quem fala NÃO é funcionário
      // e que assunto de colaborador não se aplica.
      // Antes do login: o perfil aqui é o do TOKEN, que é justamente o que a
      // trava de perfil dos agentes usa.
      const persona = await personaDoPublico(candidato, perfilAcesso, operador);
      if (persona) {
        return {
          tools: {},
          capabilities: avisoContaPendente(precisaConectar),
          agentPrompt: persona.system_prompt ?? "",
          agentName: persona.name,
          precisaConectar,
        };
      }
      // O aviso de conta sobrevive a esta saída antecipada pelo mesmo motivo da
      // saída de baixo: "manda um e-mail para o fulano" pode ser lido como
      // pedido SEM dados, e é justamente aí que a pessoa precisa do botão.
      return { tools: {}, capabilities: avisoContaPendente(precisaConectar), agentPrompt: "", precisaConectar };
    }
    // "sem dados" MAS há tool(s) FORÇADA(s) (ex.: confirmação in-chat pendente) → não
    // corta tudo: segue sem narrowing (recorte=[]) para a forçada aparecer.
    recorte = analise.precisaDados ? analise.modulos : [];
  } else if (skipAnalise) {
    // Operação de tela: sem narrowing (recorte=[] → todas as curadas) e sem LLM. A
    // PERSONA/capacidades ainda são montadas abaixo; as tools são cortadas na rota.
    onPasso?.("integracoes:analise", { pulado: true, motivo: "operação de tela (persona sem análise-LLM)" });
  }
  // RECORTE ÓRFÃO: o vocabulário do classificador vem só das tags de tools ATIVAS, então
  // quando um módulo fica sem nenhuma tool ativa ele SOME do vocabulário e o classificador
  // escolhe o vizinho plausível — cujo recorte corta justamente a ferramenta certa. Se
  // NENHUMA tool do catálogo cobre o recorte escolhido, ele não tem o que estreitar:
  // ignorar é estritamente melhor que cortar por um assunto que não existe mais.
  // O recorte por assunto existe para estreitar um catálogo de dezenas de
  // ferramentas. O do candidato tem meia dúzia, todas liberadas uma a uma — ali
  // ele só cria buraco: o classificador escolhe um módulo e some com a
  // ferramenta que o guard manda o agente chamar em seguida.
  let routingAtivo = recorte.length > 0 && !candidato;
  if (routingAtivo && !recorteTemCobertura(ctx.tools.map((t) => t.modules), recorte)) {
    onPasso?.("integracoes:recorte_orfao", {
      recorte: recorte.map((m) => m.modulo),
      acao: "ignorado (nenhuma ferramenta ativa neste assunto)",
    });
    routingAtivo = false;
  }
  /** Ferramentas que o recorte cortaria e o nome na pergunta trouxe de volta (trace). */
  const resgatadasDoRecorte: string[] = [];

  // "Login" no servidor: se a credencial da base tem session_key, valida o
  // usuário e enriquece a identidade (CPF, perfil) antes de montar as tools.
  // Falha na validação = sem tools de dados (mas o RAG segue).
  // Eixos de permissão (#4): o PERFIL de acesso à ferramenta é o p_perfil CRU do
  // token (ex.: "MASTER") — não o gestor/colaborador do login (esse só escolhe o
  // AGENTE). O OPERADOR (portal PO) tem acesso full às tools, restrito apenas pela
  // allowlist de perfil. Capturado ANTES do login sobrescrever `ident.perfil`.

  let ident = identity;
  let profileNote = "";
  /**
   * Gestor de equipe — o campo `gestor` do cadastro, que responde por um centro
   * de custo. Vem do login do ORDS, não do token.
   *
   * Fica FORA do bloco de identidade porque o filtro de escopo (mais abaixo)
   * precisa dele: a mesma pessoa pode ser gestora e fazer parte do RH, acessando
   * o Painel do Operador. Sem isto, "Minha Equipe" (`PO="nenhum"`) sumia do
   * catálogo justamente para quem tem equipe.
   */
  let gestorDeEquipe = false;
  // A conexão Oracle não faz o login do ORDS: só uma base HTTP serve de primária.
  // O login do ORDS valida uma MATRÍCULA. O candidato não tem uma — chamar
  // ali devolveria "usuário não encontrado" e derrubaria as ferramentas dele
  // por uma validação que não se aplica ao seu caso. (Disparado em `loginCedo`.)
  const login = await loginCedo;
  if (login && "falha" in login) throw login.falha; // mesmo efeito do `await` em série de antes
  if (login) {
    if (login.res) {
      const res = login.res;
      // PERSISTE as chamadas do resolvedor (token, autenticação, perfil) na aba
      // Execuções. O trace do turno morre quando a aba fecha; uma falha relatada
      // horas depois precisa estar em algum lugar. Não bloqueia o turno: gravar
      // log nunca pode ser motivo de a resposta demorar.
      for (const ch of res.chamadas ?? []) {
        void logChamadaInterna({
          baseCode,
          conversationId: runMeta?.conversationId ?? null,
          etapa: ch.etapa,
          chamada: ch,
          ok: ch.status >= 200 && ch.status < 300,
        });
      }
      if (!res.ok) {
        // Falha do login do colaborador — antes invisível no trace. Agora registra o
        // MOTIVO (login_recusado / sem_resposta / timeout / erro_rede) para diagnóstico.
        // A CHAMADA vai junto: cURL colável e o corpo da resposta resumido
        // (o ORA-/PLS- quando é erro de banco do lado do cliente). Sem isso, o
        // trace dizia só o motivo e reproduzir exigia decifrar a credencial do
        // banco à mão — foi o que custou a investigação da Stefanini.
        onPasso?.("identidade", {
          validado: false,
          motivo: res.motivo ?? "falha",
          operador,
          empresa: identity.cod_empresa,
          ...(res.chamada
            ? { http: res.chamada.status, ms: res.chamada.ms, resposta: res.chamada.resposta, curl: res.chamada.curl }
            : {}),
        });
        // O OPERADOR (portal PO) tem acesso full que NÃO depende do login do colaborador:
        // segue com a identidade do token (sem enriquecer) em vez de perder todas as tools.
        // Os demais painéis falham FECHADO (sem tools de dados; só documentação).
        if (!operador) {
          return {
            tools: {},
            capabilities:
              "Não foi possível validar este usuário no sistema agora. Responda apenas com a " +
              "documentação e oriente-o a procurar o RH para dados pessoais.",
            agentPrompt: "",
          };
        }
      } else {
        ident = res.identity;
        gestorDeEquipe = res.profile?.gestorDeEquipe === true;
        if (res.profile?.nome) {
          profileNote =
            `Usuário identificado: ${res.profile.nome}` +
            (res.profile.cargo ? ` — ${res.profile.cargo}` : "") +
            (res.profile.perfil ? ` (perfil ${res.profile.perfil})` : "") +
            (res.profile.gestorDeEquipe ? ", gestor de centro de custo" : "") +
            ". ";
        }
        onPasso?.("identidade", {
          validado: true,
          nome: res.profile?.nome ?? null,
          // Perfil do TOKEN — o login não o altera mais. `gestor_equipe` é o campo
          // `gestor` do cadastro (responde por um centro de custo), que é outra coisa.
          perfil: res.identity.perfil ?? null,
          gestor_equipe: res.profile?.gestorDeEquipe ?? false,
        });
      }
    }
  }

  const perm = await permCedo;
  const restritoSalario = perm !== "nao_se_aplica" && (perm === null || !perm.verSalario);
  if (perm !== "nao_se_aplica") {
    onPasso?.("identidade:cadastro", perm
      ? { cadastrado: perm.cadastrado, bloqueado: perm.bloqueado, ver_salario: perm.verSalario }
      : { apurado: false, ver_salario: false });
    if (perm && (!perm.cadastrado || perm.bloqueado)) {
      const quem = String(identity.usuario ?? "").trim().toUpperCase();
      return {
        acessoNegado:
          `O seu usuário (${quem}) está ${perm.cadastrado ? "bloqueado" : "sem cadastro"} no cadastro de usuários do sistema, ` +
          "por isso não posso consultar nem informar dados. Procure o administrador do sistema para revisar o seu acesso.",
        tools: {},
        capabilities:
          `O usuário ${quem} está ${perm.cadastrado ? "BLOQUEADO" : "SEM CADASTRO"} no cadastro de usuários do sistema, ` +
          "então não há dados liberados para ele. Não consulte nem invente dados: diga que o acesso dele está " +
          (perm.cadastrado ? "bloqueado" : "não cadastrado") +
          " e que procure o administrador do sistema. Dúvidas de uso pela documentação seguem permitidas.",
        agentPrompt: "",
      };
    }
  }

  const db = createAdminClient();
  const [{ data: agents }, { data: links }] = await Promise.all([
    db.from("ai_agents").select("id, key, name, description, system_prompt, priority, requires_perfil, is_default, publico").eq("active", true),
    db.from("ai_agent_tools").select("agent_id, tool_id"),
  ]);
  // Trava por PERFIL: um agente que exige um perfil só entra quando o perfil do
  // TOKEN (p_perfil, mandado pelo portal) confere — nunca vem do modelo, e o login
  // não o altera. Ser gestor de um centro de custo NÃO muda o perfil da pessoa.
  // O OPERADOR (portal PO) é elegível a TODOS os agentes (acesso full).
  // PÚBLICO primeiro, e sem a exceção do operador: o painel do candidato manda
  // o mesmo p_perfil do colaborador (podendo até ser MASTER), então deixar o
  // atalho do operador valer aqui devolveria ao candidato o catálogo inteiro.
  const doPublico = (agents ?? []).filter((a) =>
    (a.publico ?? "colaborador") === (candidato ? "candidato" : "colaborador") || (a.publico ?? "colaborador") === "ambos",
  );
  const elegiveis = candidato
    ? doPublico
    : operador
      ? doPublico
      : doPublico.filter((a) => perfilAtende(a.requires_perfil, ident.perfil));
  const elegiveisIds = new Set(elegiveis.map((a) => a.id));
  const curated = new Set((links ?? []).filter((l) => elegiveisIds.has(l.agent_id)).map((l) => l.tool_id));
  // CLAIMED = tools curadas sob ALGUM agente ativo (elegível OU não p/ este usuário). É a
  // distinção que conserta as ÓRFÃS: uma tool CLAIMED mas por agente NÃO-elegível fica
  // EXCLUÍDA (respeita a trava de perfil do agente). Uma tool de LEITURA sem agente algum
  // (órfã da importação ORDS) é reclamada pelo(s) agente(s) PADRÃO (is_default): se houver
  // um default elegível, ela aparece — controlada por panel_scope + allowlists. (Órfã de
  // ESCRITA segue excluída — abaixo.) Sem isto, ~61 tools ativas sem vínculo (requisições,
  // candidatos, seleção…) nunca apareciam.
  const idsAgentesAtivos = new Set((agents ?? []).map((a) => a.id));
  const claimed = new Set((links ?? []).filter((l) => idsAgentesAtivos.has(l.agent_id)).map((l) => l.tool_id));
  // Há um agente PADRÃO elegível para este usuário? (reclama as órfãs de leitura)
  const temDefaultElegivel = elegiveis.some((a) => a.is_default);
  // Qual agente elegível "responde" por cada tool (para o log). O 1º vínculo vence.
  const agentKeyById = new Map(elegiveis.map((a) => [a.id, a.key]));
  const agentKeyByTool = new Map<string, string>();
  for (const l of links ?? []) {
    if (agentKeyById.has(l.agent_id) && curated.has(l.tool_id) && !agentKeyByTool.has(l.tool_id)) {
      agentKeyByTool.set(l.tool_id, agentKeyById.get(l.agent_id)!);
    }
  }
  // O fallback "expõe todas as habilitadas" só vale quando NÃO há NENHUM agente
  // ativo (setup inicial). Com agentes ativos, quem não tem agente elegível
  // fica sem tools — não com todas (senão a trava de perfil vazaria).
  const temAgentes = (agents ?? []).length > 0;

  const tools: ToolSet = {};
  // Instruções próprias das tools EXPOSTAS — concatenadas na nota de capacidades
  // (ex.: uma tool externa que precisa de um passo/formato específico).
  const promptsFerramentas: string[] = [];
  // Dedup POR TURNO + teto de chamadas: modelos às vezes re-chamam a MESMA consulta em
  // loop (ex.: Gemini 3 re-emitindo function calls sem thoughtSignature) e martelam a API
  // com a mesma matrícula dezenas de vezes. Dentro de um turno o resultado não muda: a 2ª
  // chamada idêntica (só GET/leitura) devolve o já obtido, sem rebater na API; e um teto
  // impede o loop de rodar sem fim.
  const dedupTurno = new Map<string, unknown>();
  const chaveDeArgs = (a: unknown): string => {
    if (!a || typeof a !== "object") return String(a);
    const o = a as Record<string, unknown>;
    return Object.keys(o).sort().map((k) => `${k}=${JSON.stringify(o[k])}`).join("&");
  };
  let chamadasIntegracao = 0;
  const MAX_CHAMADAS_INTEGRACAO = 40;

  // ── ACESSO PARAMETRIZADO (área /gestao) + PERMISSÕES DO ERP ──────────────
  // Carregado UMA vez por turno: com ~88 tools ativas, resolver por ferramenta
  // seriam 88 idas ao banco e 88 ao ORDS por mensagem. As duas camadas entram
  // logo depois da allowlist de `ai_base_tools` e antes do recorte por assunto.
  const acesso = await montarContextoDeAcesso(baseCode, {
    painel: portalAcesso ?? null,
    perfil: perfilAcesso ?? null,
    usuario: identity.usuario ?? null,
  });
  onPasso?.("integracoes:acesso", {
    regras: acesso.resumo.regras,
    permissoes_apuradas: acesso.resumo.permissoesApuradas,
    modulos_do_usuario: acesso.resumo.modulosDoUsuario,
    taxonomia: acesso.resumo.taxonomiaConhecida,
  });

  // ── 1) ELEGÍVEIS: passam curadoria + acesso + recorte por assunto + escopo de painel ──
  const elegiveisTools: Array<{
    bt: (typeof ctx.tools)[number];
    escopo: ReturnType<typeof escopoDoPainel>;
    paramsEscopo: ReturnType<typeof aplicarEscopoParams>;
    loopEscopo: ReturnType<typeof loopSobEscopo>;
  }> = [];
  for (const bt of ctx.tools) {
    // Exclui quando NÃO curada e: (a) CLAIMED por agente não-elegível (trava de perfil); OU
    // (b) órfã de ESCRITA — write sem curadoria não tem confirmação (guard), então NÃO é
    // exposta solta (o modelo poderia gravar sem confirmação); OU (c) órfã de LEITURA mas
    // SEM agente PADRÃO elegível — sem um default, a órfã não tem "dono" e não aparece.
    const ehEscrita = String(bt.tool.method ?? "GET").toUpperCase() !== "GET";
    if (temAgentes && !curated.has(bt.toolId) && (claimed.has(bt.toolId) || ehEscrita || !temDefaultElegivel)) continue;
    // Allowlist (#4): portal × empresa × perfil por (base, ferramenta). Vazio = liberado.
    if (
      !acessoFerramenta(
        { portais: bt.portais, empresas: bt.empresas, perfis: bt.perfis },
        { portal: portalAcesso, empresa: identity.cod_empresa, perfil: perfilAcesso, operador },
      )
    )
      continue;
    // ACESSO PARAMETRIZADO + PERMISSÕES DO ERP. Vem DEPOIS da allowlist e ANTES
    // do recorte por assunto, porque é decisão de PERMISSÃO: uma tool proibida
    // não deve ser resgatada mais adiante pelo léxico nem pelas dependências.
    // `always_include` NÃO isenta — uma ferramenta essencial que a pessoa não
    // pode ver continua não podendo.
    const vereditoAcesso = acesso.permite(bt.tool.key, bt.modules);
    if (vereditoAcesso !== true) {
      onPasso?.("integracoes:acesso", {
        tool: bt.tool.key,
        resultado: "bloqueada",
        ...(vereditoAcesso.tipo === "regra"
          ? { motivo: "regra", alvo_tipo: vereditoAcesso.alvo_tipo, alvo: vereditoAcesso.alvo }
          : { motivo: "sem_modulo_no_erp" }),
      });
      continue;
    }
    // Recorte por assunto (Opção A): só filtra tools QUE TÊM módulo/submódulo
    // parametrizado. Tool sem tag = sempre consultada (não há assunto para
    // excluir). Essenciais também passam sempre.
    // RECORTE por assunto — com RESGATE LEXICAL. O classificador escolhe UM recorte e
    // uma pergunta com dois assuntos perde o outro: "candidatos … da requisição de
    // pessoal 57695" virou só GESTÃO DE CANDIDATOS, e requisicoes_req_pessoal (tag
    // REQUISIÇÕES) sumiu do turno — enquanto o roteador de fonte, que olha o catálogo
    // inteiro, a apontava como a MELHOR (0.74). Quem é citada pelo nome na pergunta
    // (2+ termos, para o recorte não virar letra morta) sobrevive ao corte.
    if (
      routingAtivo &&
      !bt.alwaysInclude &&
      !sempreIncluir?.includes(bt.tool.key) &&
      bt.modules.length > 0 &&
      !toolNoRecorte(bt.modules, recorte)
    ) {
      if (forcaLexical(bt.tool.name, bt.tool.key, question ?? "", bt.tool.search_terms) < 2) continue;
      resgatadasDoRecorte.push(bt.tool.key);
    }
    // ESCOPO POR PAINEL (PO/PG/PC): "nenhum" tira a tool do painel; "próprios"/"equipe"
    // reescrevem empresa/matrícula para a IDENTIDADE (a IA nem vê esses campos, então não
    // há como pedir os dados de outra pessoa). "próprios" sem matrícula do usuário FALHA
    // FECHADO — nunca cai para "todos".
    const escopo = escopoDoPainel(bt.tool.panel_scope, portalAcesso, candidato, gestorDeEquipe);
    if (escopo === "nenhum") {
      onPasso?.("integracoes:escopo", { tool: bt.tool.key, painel: portalAcesso ?? "?", gestor: gestorDeEquipe, resultado: "bloqueada" });
      continue;
    }
    // "próprios" precisa de QUEM é o próprio: matrícula para colaborador, código
    // para candidato. Sem isso a consulta iria sem recorte — falha FECHADO.
    const chaveDoProprio = candidato ? ident.cod_candidato : ident.matricula;
    if (escopo === "proprios" && !String(chaveDoProprio ?? "").trim()) {
      onPasso?.("integracoes:escopo", {
        tool: bt.tool.key,
        resultado: candidato
          ? "bloqueada (sem código de candidato para 'próprios')"
          : "bloqueada (sem matrícula para 'próprios')",
      });
      continue;
    }
    elegiveisTools.push({
      bt,
      escopo,
      paramsEscopo: aplicarEscopoParams(bt.tool.params, escopo, candidato),
      loopEscopo: loopSobEscopo(bt.tool.loop, bt.tool.params, escopo),
    });
  }

  if (resgatadasDoRecorte.length) {
    onPasso?.("integracoes:resgate_recorte", { tools: resgatadasDoRecorte, recorte: recorte.map((m) => (m.submodulo ? `${m.modulo}/${m.submodulo}` : m.modulo)) });
  }

  // ── 2) TOP-K por relevância LEXICAL (menos tokens + escolha mais precisa) ──────
  // O classificador já estreitou para um assunto; aqui, nos módulos gordos (ex.: 26
  // tools), ficamos só com as MAX_TOOLS_MODELO mais relevantes à pergunta. Essenciais/
  // forçadas sempre entram; sem sinal lexical → mantém TODAS (não arrisca a assertividade).
  // Custo ZERO — sem chamada de embedding (ver tool-narrow.ts).
  // MULTI-FACETA: pergunta com várias intenções precisa de mais vagas — cada intenção
  // traz as suas. Teto do composto (18) mesmo sem a chavinha de relax.
  const facetasSim = (simFacetas ?? []).filter((f) => f.sim?.size);
  const multiFaceta = facetasSim.length > 1;
  const maxTools = relaxComposto || multiFaceta ? MAX_TOOLS_COMPOSTO : MAX_TOOLS_MODELO;
  // DESEMPATE de ambiguidade: quando duas tools quase sinônimas disputam o topo, a
  // perdedora sai do turno (regra pareada ou prioridade no grupo) — senão as duas
  // chegam ao modelo e o erro de escolha vira dele. Vai para o trace.
  const cortesDesempate: CorteDesempate[] = [];
  // QUALIDADE da seleção: sem isto o modelo recebia ferramentas a 0.5x sem nenhum
  // sinal de que eram fracas — e respondia como se fossem as certas.
  const diag: { selecao: InfoSelecao | null; ranking: RankingSelecao | null } = { selecao: null, ranking: null };
  // EXCLUSIVO: a escolha já foi feita (pela pessoa, no gate de fontes). O top-K
  // não tem o que decidir, e rodá-lo só acrescentaria ferramentas que ninguém pediu.
  // APRENDIZADO: perguntas parecidas já resolvidas puxam para a ferramenta que
  // funcionou. Entra ANTES do corte — depois não adiantaria, o corte já teria
  // acontecido — e só reordena quem sobreviveu aos filtros de acesso e assunto.
  let simFinal = sim ?? null;
  if (sim?.size && question?.trim()) {
    const viz = await vizinhosDeUso(db, baseCode, question);
    const bonus = bonusDeUso(viz);
    if (bonus.size) {
      simFinal = aplicarAprendizado(sim, bonus);
      onPasso?.("integracoes:aprendizado", {
        vizinhos: viz.slice(0, 5).map((v) => `${v.tool_key} (${v.amostras}x, ${v.peso.toFixed(2)})`),
      });
    }
  }
  const manter = soAsForcadas && sempreIncluir?.length
    ? new Set(sempreIncluir)
    : selecionarTopK(
    elegiveisTools.map((e) => ({
      key: e.bt.tool.key,
      name: e.bt.tool.name,
      description: e.bt.tool.description ?? "",
      searchTerms: e.bt.tool.search_terms ?? null,
      alwaysInclude: e.bt.alwaysInclude,
      prioridade: e.bt.prioridade,
      grupo: e.bt.grupoAmbiguidade,
    })),
    question ?? "",
    maxTools,
    sempreIncluir?.length ? new Set(sempreIncluir) : undefined,
    simFinal,
    relaxComposto,
    { regras: ctx.regrasDesempate, onCorte: (cs) => cortesDesempate.push(...cs), onSelecao: (i) => { diag.selecao = i; }, onRanking: (r) => { diag.ranking = r; } },
    multiFaceta ? facetasSim.map((f) => f.sim) : null,
  );
  if (cortesDesempate.length) {
    onPasso?.("integracoes:desempate", {
      cortes: cortesDesempate.map((c) => `${c.perdedora} ⟵ ${c.vencedora} (${c.via}${c.modo ? `/${c.modo}` : ""})`),
    });
  }
  // DEPENDÊNCIAS: descrição que manda chamar outra ferramenta ANTES (ex.: linha_tempo
  // exige linha_tempo_fato) traz a citada junto. Sem isto o modelo recebia a ferramenta
  // sem a chave dela — e a própria descrição o proíbe de inventar o parâmetro.
  const liteDe = (e: (typeof elegiveisTools)[number]) => ({
    key: e.bt.tool.key,
    name: e.bt.tool.name,
    description: e.bt.tool.description ?? "",
    alwaysInclude: e.bt.alwaysInclude,
    paramsModelo: ((e.bt.tool.params ?? []) as { nome?: string; origem?: string }[])
      .filter((p) => p?.origem === "modelo" && p?.nome)
      .map((p) => p.nome!),
  });
  // No modo exclusivo nem dependência entra: "só as forçadas" tem de valer até o
  // fim, senão o corte vaza pelo mesmo caminho que faz o teto de 12 virar 30.
  const deps = soAsForcadas
    ? []
    : (() => {
        const sel = elegiveisTools.filter((e) => manter.has(e.bt.tool.key)).map(liteDe);
        const todas = elegiveisTools.map(liteDe);
        const citadas = dependenciasCitadas(sel, todas);
        const ja = new Set(citadas.map((d) => d.key));
        const estruturais = dependenciasEstruturais(sel, todas).filter((d) => !ja.has(d.key));
        // Pedido de contagem: a ferramenta que conta entra protegida (QA de repetição 16/12).
        const contagem = pedeContagem(question ?? "") && todas.some((t) => t.key === TOOL_CONTAGEM)
          ? [{ key: TOOL_CONTAGEM, porCausaDe: "pedido de contagem" }]
          : [];
        const out = [...citadas, ...estruturais];
        for (const c of contagem) if (!out.some((d) => d.key === c.key)) out.push(c);
        return out;
      })();
  if (deps.length) {
    for (const d of deps) manter.add(d.key);
    onPasso?.("integracoes:dependencias", { puxadas: deps.map((d) => `${d.key} (por ${d.porCausaDe})`) });
  }
  /**
   * TETO DE VERDADE. Até aqui `MAX_TOOLS_MODELO` só valia dentro do top-K:
   * essenciais entram fora da cota, o resgate lexical devolve quem o recorte
   * cortou, e as dependências são somadas DEPOIS. Medido: mediana 11, máximo 27
   * para um teto de 6.
   *
   * Agora o corte é sobre o TOTAL, e a ordem de quem fica é explícita:
   *   1. forçadas (a pessoa escolheu, ou é a pendência de confirmação)
   *   2. maior similaridade — já com o bônus de aprendizado aplicado
   * As essenciais deixam de ser incondicionais: `meus_dados` numa pergunta sobre
   * outra pessoa é peso morto, e peso morto agora custa vaga.
   */
  /**
   * DEPENDÊNCIA NÃO DISPUTA VAGA — ela é requisito de quem já ganhou.
   *
   * Relatado pelo Igor (17/08): pediu "colaboradores que trabalharam hoje em X
   * unidade" e o agente mandou `empresa` e `matrícula` em vez de só a data. O
   * trace mostra por quê: `integracoes:teto` cortou `estrutura_filiais`,
   * `estrutura_empresas` e `lista_opcoes` — exatamente as ferramentas que
   * traduzem "unidade X" num código. Sem elas o modelo não tem como resolver o
   * parâmetro, e preenche com o que sobra na sessão.
   *
   * A causa é de ORDEM: as dependências entram acima (linha ~616) e este corte,
   * logo em seguida, as ordena por SIMILARIDADE com a pergunta. Mas uma
   * ferramenta de estrutura tem baixa similaridade por definição —
   * `estrutura_filiais` fala de filiais, não de "quem trabalhou hoje". O teto
   * desfazia a resolução de dependência que a linha de cima tinha acabado de
   * fazer.
   *
   * Agora são três faixas, nesta ordem: forçadas → dependências → similaridade.
   * E o teto ganha folga do tamanho das dependências, com um teto DURO por cima:
   * sem a folga elas empurrariam para fora justamente as ferramentas que as
   * puxaram, e aí o remédio viraria outra doença. Foi o que aconteceu antes,
   * quando "teto de 6" virava 30 — por isso a folga é limitada, e não infinita.
   */
  const chavesDep = new Set(deps.map((d) => d.key));
  if (!soAsForcadas) {
    const r = aplicarTetoTools({
      candidatas: manter,
      forcadas: sempreIncluir ?? [],
      dependencias: chavesDep,
      similaridade: simFinal ?? undefined,
      maxTools,
      tetoDuro: TETO_DURO_TOOLS,
    });
    if (r.cortadas.length) {
      for (const k of r.cortadas) manter.delete(k);
      onPasso?.("integracoes:teto", { teto: r.teto, base: maxTools, dependencias: chavesDep.size, cortadas: r.cortadas });
    }
  }

  const selecionadas = elegiveisTools.filter((e) => manter.has(e.bt.tool.key));

  // ── DADOS DO PRÓPRIO USUÁRIO, buscados sem o modelo ────────────────────────
  // `meus_dados` não tem um único parâmetro de origem `modelo` — tudo vem da
  // identidade e da credencial. Então o servidor a resolve sozinho, e o modelo
  // começa o turno já sabendo a lotação de quem está falando. O que se ganha não
  // é o tempo da chamada (~50ms): é um PASSO do laço agêntico, que tem teto de 3
  // a 6 por turno. Passa pelo mesmo cache das demais (escopo por usuário), então
  // depois da primeira vez custa zero.
  let meusDados: MeusDados | undefined;
  const btMeus = elegiveisTools.find((e) => e.bt.tool.key === TOOL_MEUS_DADOS)?.bt;
  if (btMeus?.baseUrl && ident.matricula) {
    try {
      const credMeus = btMeus.credentialId ? await loadCredentialSecret(btMeus.credentialId) : null;
      const r = await getCachedExecMeta(
        `${baseCode}:${TOOL_MEUS_DADOS}:${cacheArgsKey({}, ident, "user")}`,
        TTL_MEUS_DADOS,
        () => executeTool({ tool: btMeus.tool, baseUrl: btMeus.baseUrl!, credential: credMeus, modelArgs: {}, identity: ident }),
      );
      if (r.result.ok) {
        const recorte = recortarMeusDados(r.result.data);
        if (recorte.length) meusDados = recorte;
        onPasso?.("integracoes:meus_dados", { campos: recorte.length, cache: r.cached });
      }
    } catch (e) {
      // Best-effort: sem os dados o turno segue igual a antes (o modelo chama a
      // ferramenta). Falhar aqui não pode derrubar a montagem do toolset.
      onPasso?.("integracoes:meus_dados", { erro: e instanceof Error ? e.message.slice(0, 120) : "falhou" });
    }
  }
  // Rastreio das facetas: o que CADA intenção da pergunta trouxe. Sem isto, uma
  // intenção sem ferramenta some sem deixar pista (foi assim que o caso apareceu).
  if (multiFaceta) {
    onPasso?.("integracoes:facetas", {
      total: facetasSim.length,
      teto: maxTools,
      facetas: facetasSim.map((f) => {
        const top = [...f.sim.entries()]
          .filter(([k]) => manter.has(k))
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([k, s]) => `${k} ${s.toFixed(2)}`);
        return `${f.faceta.slice(0, 60)} → ${top.join(", ") || "(nada)"}`;
      }),
    });
  }
  if (selecionadas.length < elegiveisTools.length) {
    onPasso?.("integracoes:top_k", {
      de: elegiveisTools.length,
      para: selecionadas.length,
      modo: multiFaceta ? `multifaceta(${facetasSim.length})` : sim?.size ? "semantico" : "lexico",
      relax: !!relaxComposto,
      // Mostra a similaridade de cada tool mantida — visibilidade da precisão no trace.
      mantidas: selecionadas.map((e) => (sim?.size ? `${e.bt.tool.key} ${(sim.get(e.bt.tool.key) ?? 0).toFixed(2)}` : e.bt.tool.key)),
    });
  }

  // ── 3) BUILD: monta o toolset do AI SDK só das ferramentas selecionadas ────────
  const essenciais: string[] = [];
  const paramsPorTool: Record<string, unknown> = {};
  /** O guard de período já falou neste turno? Ver a checagem no `execute`. */
  let jaBarrouPeriodo = false;
  for (const { bt, escopo, paramsEscopo, loopEscopo } of selecionadas) {
    if (bt.alwaysInclude) essenciais.push(bt.tool.key);
    // Sem repetir: uma FAMÍLIA de ferramentas costuma compartilhar a mesma regra
    // de condução (as sete de férias, por exemplo). Empilhar a mesma instrução
    // sete vezes não a reforça — só gasta token e afoga as outras.
    const sp = bt.tool.system_prompt?.trim();
    if (sp && !promptsFerramentas.includes(sp)) promptsFerramentas.push(sp);
    paramsPorTool[bt.tool.key] = bt.tool.params;
    tools[bt.tool.key] = tool({
      description: [bt.tool.description, bt.tool.response_hint, ROTEIRO_SERVIDOR[bt.tool.key]].filter(Boolean).join(" "),
      inputSchema: buildModelSchema(paramsEscopo, loopEscopo),
      // Envelopa o retorno: se for uma LISTA, registra o dataset completo e injeta
      // `_dataset` (o relatório usa isso p/ incluir todas as linhas — ver #4).
      execute: async (args, options) => {
        // Id da chamada (dado pelo SDK): carimba todos os passos desta execução para
        // que a tela consiga correlacioná-los mesmo com várias tools em paralelo.
        const idChamada = idDaChamada(options);
        const marca = idChamada ? { id: idChamada } : {};
        /**
         * PERÍODO EXIGIDO E NÃO INFORMADO — a chamada não sai.
         *
         * Onze ferramentas exigem data. Sem período dito pela pessoa, o modelo
         * inventa um: foi assim que "eventos de apuração da matrícula 205818"
         * devolveu 114 eventos de um intervalo que ninguém pediu.
         *
         * Aqui, e não antes do modelo escolher: naquele ponto a rota vê as ~20
         * ferramentas ofertadas, e bastava uma exigir data para perguntar — 14%
         * de TODOS os turnos, incluindo "Faça um PDF dessa análise" e "Hi".
         */
        if (periodoInformado === false && !jaBarrouPeriodo && faltaPeriodoNaChamada(bt.tool.params, false)) {
          /**
           * UMA VEZ POR TURNO, e não uma por chamada.
           *
           * Em 20/08 este guard recusou CATORZE chamadas seguidas de
           * `historico_financeiro` no mesmo turno, com "PERÍODO NÃO INFORMADO".
           * O modelo estava fazendo a coisa certa — buscar o FGTS de cada
           * colaborador — e cada tentativa batia na mesma parede. Gastou 92.984
           * tokens, não entregou nada, e o usuário escreveu "Desisto".
           *
           * O recado só precisa ser dado uma vez: depois disso, o modelo já sabe
           * e insistir é laço. Se ele seguir mesmo assim, é melhor devolver dados
           * de um período que talvez não seja o pedido do que devolver nada.
           */
          jaBarrouPeriodo = true;
          onPasso?.("periodo_ausente", { tool: bt.tool.key, ...marca });
          return respostaFaltaPeriodo();
        }
        // Repetição IDÊNTICA no mesmo turno (loop do modelo) → devolve o já obtido, sem
        // rebater na API. Só leituras (GET); escrita nunca é deduplicada.
        /**
         * PROCEDÊNCIA DO IDENTIFICADOR — a chamada nem sai.
         *
         * O modelo escreveu "Encontrei! TONY OLIVEIRA tem a matrícula 269084" e
         * consultou seis ferramentas com esse número. Conferido contra a API:
         * 269084 não existia em campo nenhum de nenhum dos 96 registros. Foi
         * inventado e narrado como consulta.
         *
         * Aqui não se pede honestidade ao modelo: ou o número passou por este
         * turno (resultado, identidade ou o que a pessoa digitou), ou a chamada
         * é bloqueada. Um identificador inventado que por acaso EXISTA devolve
         * dados verdadeiros da pessoa errada — e ninguém percebe.
         */
        {
          const alvos = Object.entries((args ?? {}) as Record<string, unknown>).filter(([k, v]) => ehParamDePessoa(k) && v != null && v !== "");
          if (alvos.length) {
            const linhas = (datasets?.list ?? []).flatMap((d) => d.rows as unknown as Record<string, unknown>[]);
            const fonte = {
              linhas,
              identidade: [ident.matricula, ident.cod_empresa, ident.usuario, ident.cpf, ident.cod_candidato],
              texto: question ?? "",
              // Turnos anteriores da MESMA conversa — dado real, nunca texto do modelo.
              idsAnteriores,
            };
            for (const [k, v] of alvos) {
              const valores = Array.isArray(v) ? v : [v];
              const invento = valores.find((x) => !temProcedencia(x, fonte));
              if (invento !== undefined) {
                onPasso?.("procedencia_bloqueada", { ...marca, tool: bt.tool.key, param: k, valor: String(invento) });
                // As ferramentas DO TURNO: a recusa nomeia uma que exista aqui.
                return recusaSemProcedencia(k, invento, selecionadas.map((e) => e.bt.tool.key));
              }
            }
          }
          // EMPRESA E FILIAL: o mesmo princípio, com critério próprio (ver
          // `temProcedenciaEstrutura`). QA 15/12/2026: 26, 5 e 31 chutados.
          const codigos = Object.entries((args ?? {}) as Record<string, unknown>)
            .map(([k, v]) => [k, v, tipoDeCodigoEstrutura(k)] as const)
            .filter(([, v, t]) => t && v != null && v !== "");
          if (codigos.length) {
            const fonte = {
              // Entidade nomeada na mensagem (marca da rota): só valem as linhas DESTE turno —
              // a tabela de outra empresa, de um turno anterior, não prova o código de agora.
              linhas: (datasets?.list ?? [])
                .slice(idsAnteriores?.has(SO_LINHAS_DO_TURNO) ? datasetsNoInicio : 0)
                .flatMap((d) => d.rows as unknown as Record<string, unknown>[]),
              identidade: [ident.cod_empresa],
              texto: question ?? "",
              idsAnteriores,
            };
            for (const [k, v, tipo] of codigos) {
              if (temProcedenciaEstrutura(v, tipo!, fonte)) continue;
              onPasso?.("procedencia_bloqueada", { ...marca, tool: bt.tool.key, param: k, valor: String(v), tipo });
              const recusa = recusaSemProcedenciaEstrutura(k, v, tipo!, selecionadas.map((e) => e.bt.tool.key));
              /**
               * O SERVIDOR RESOLVE O NOME (QA de repetição, 16/12/2026): a recusa mandava
               * buscar pelo nome, a ferramenta estava na mesa, e o modelo preferiu pedir ao
               * operador o "código da empresa W3haus". Quando a mensagem nomeia a empresa,
               * a busca é feita aqui e o resultado vai junto da recusa.
               */
              const termo = tipo === "empresa" ? entidadeNomeada(question ?? "") : null;
              const busca = termo && bt.tool.key !== "estrutura_empresas" ? tools.estrutura_empresas : undefined;
              if (termo && busca?.execute) {
                try {
                  const r = (await busca.execute({ nome: termo }, { toolCallId: `auto-empresa-${Date.now()}`, messages: [] } as never)) as Record<string, unknown>;
                  const itens = (Array.isArray(r?.items) ? r.items : []) as Record<string, unknown>[];
                  const achadas = itens.slice(0, 5).map((e) => `${e.cod_empresa} — ${e.nome_empresa ?? e.razao_social ?? ""}`.trim());
                  onPasso?.("procedencia:resolvida_pelo_servidor", { termo, achadas: achadas.length });
                  if (achadas.length === 1)
                    return { ...recusa, _resolvido_pelo_servidor: `O cadastro tem UMA empresa para "${termo}": ${achadas[0]}. Refaça AGORA a chamada com ${k}=${String(itens[0]!.cod_empresa)} — não pergunte o código ao usuário.` };
                  if (achadas.length > 1)
                    return { ...recusa, _resolvido_pelo_servidor: `O cadastro tem ${achadas.length} empresas para "${termo}": ${achadas.join("; ")}. Pergunte ao usuário QUAL delas, oferecendo estas opções pelo nome.` };
                } catch { /* sem resolução automática: a recusa original basta */ }
              }
              return recusa;
            }
          }
        }
        const chaveDedup = String(bt.tool.method ?? "GET").toUpperCase() === "GET" ? `${bt.tool.key}:${chaveDeArgs(args)}` : null;
        if (chaveDedup && dedupTurno.has(chaveDedup)) {
          // Sem este passo, dedup e cache ficam indistinguíveis na tela — e o modelo
          // repetindo a mesma chamada em rajada é justamente a patologia que o log
          // existe para diagnosticar.
          onPasso?.("integracoes:dedup", { ...marca, tool: bt.tool.key });
          return dedupTurno.get(chaveDedup);
        }
        if (chamadasIntegracao >= MAX_CHAMADAS_INTEGRACAO)
          return { erro: `Já foram feitas ${MAX_CHAMADAS_INTEGRACAO} consultas nesta rodada (provável repetição em loop). Responda com o que já foi coletado; se faltar informação, peça ao usuário para refinar — menos itens por vez ou uma pergunta de cada vez.` };
        chamadasIntegracao++;
        // Requisições HTTP desta chamada do modelo (o loop faz várias). Viram UM passo
        // `integracoes:curl` consolidado quando a chamada termina.
        const chamadasHttp: ChamadaHttp[] = [];
        // Instrumentação: registra o que o MODELO recebeu de fato (amostra × total,
        // poda de emergência, id do dataset). Nenhum passo do trace media isso — sem
        // esse número não dá para saber qual perda de contexto é a real.
        const _promessa = (async () => {
          const _brutoApi = await (async () => {
        try {
          if (!bt.baseUrl) return { erro: "Endpoint não configurado para esta base." };
          const credential = bt.credentialId ? await loadCredentialSecret(bt.credentialId) : null;
          const modelArgs = (args ?? {}) as Record<string, unknown>;
          // runOnce: UMA chamada à API (guard por chamada + exec + cache/dedup/
          // termo/arquivos + LOG em ai_tool_runs). O guard roda POR CHAMADA para
          // validar CADA valor de um loop (ex.: cada matrícula da equipe do gestor)
          // — a matrícula-alvo nunca é confiada cega.
          const runOnce = async (callArgs: Record<string, unknown>, stepIndex: number) => {
            // Escopo por painel + "nunca os próprios": roda por CHAMADA (valida cada
            // valor de um loop). "todos" sem exclude_self dispensa a checagem.
            if (escopo !== "todos" || bt.tool.exclude_self) {
              const gp = await runGuard("escopo_painel", {
                baseUrl: bt.baseUrl!,
                baseCode,
                credential,
                identity: ident,
                modelArgs: callArgs,
                // Com os parâmetros, o guard confere o PAR empresa+matrícula que
                // de fato vai na requisição (ver `alvoDaConsulta`).
                params: paramsEscopo,
                panelScope: escopo,
                excludeSelf: bt.tool.exclude_self === true,
              });
              if (!gp.ok) {
                // Dentro de um LOOP, a recusa de uma iteração era engolida pela agregação
                // e a chamada inteira saía verde no log. O motivo real só existia num
                // console.warn do servidor — invisível para quem opera em produção.
                onPasso?.("integracoes:guard", {
                  ...marca, tool: bt.tool.key, guard: "escopo_painel", ok: false, erro: gp.erro,
                });
                return { erro: gp.erro };
              }
            }
            // OPERADOR: a empresa que o modelo escolheu precisa estar entre as liberadas ao
            // usuário (17/12/2026). Sem isto, ferramentas que não mandam o usuário ao ORDS
            // deixavam o operador restrito ler qualquer empresa. Gestor/colaborador já têm o
            // escopo por equipe/próprios acima.
            if (String(ident.portal ?? "").trim().toUpperCase() === "PO") {
              const empPedida = empresaPedidaPeloModelo(bt.tool.params, callArgs);
              if (empPedida) {
                const ge = await empresaLiberadaOperador(
                  { baseUrl: bt.baseUrl!, baseCode, credential, identity: ident, modelArgs: callArgs },
                  empPedida,
                );
                if (!ge.ok) {
                  onPasso?.("integracoes:guard", {
                    ...marca, tool: bt.tool.key, guard: "empresa_liberada_po", ok: false, erro: ge.erro,
                  });
                  return { erro: ge.erro };
                }
              }
            }
            if (bt.tool.guard) {
              const g = await runGuards(bt.tool.guard, {
                baseUrl: bt.baseUrl!,
                baseCode,
                credential,
                identity: ident,
                modelArgs: callArgs,
                params: paramsEscopo,
                confirm: buildConfirmDeps(baseCode),
                toolKey: bt.tool.key,
                actionLabel: bt.tool.name,
              });
              if (!g.ok) {
                onPasso?.("integracoes:guard", {
                  ...marca, tool: bt.tool.key, guard: bt.tool.guard, ok: false, erro: g.erro,
                });
                return { erro: g.erro };
              }
            }
            const t0 = Date.now();
            const doExec = () =>
              executeTool({
                tool: { ...bt.tool, params: paramsEscopo }, baseUrl: bt.baseUrl!, credential, modelArgs: callArgs, identity: ident,
                // SQL no banco: a cauda lenta das visões curadas passa de 15 s (medido 17/12: 4 a 28 s) e o
                // aborto aos 15 s deixava a consulta rodando no banco e o modelo tentando de novo.
                ...(SQL_GENERICO.has(bt.tool.key) ? { timeoutMs: 30_000 } : {}),
              });
            // Cache em memória p/ dados quase-estáticos (estrutura, equipe, cadastro):
            // evita rebater na API a cada mensagem. Só guarda resultados OK.
            let result: ExecResult | null = null;
            let threw: string | null = null;
            let cachedHit = false;
            try {
              // Busca por nome/cidade vai sempre ao servidor (ver `buscaNoServidor`).
              if (bt.tool.cache_ttl && !(bt.tool.key.startsWith("estrutura_") && buscaNoServidor(callArgs))) {
                const m = await getCachedExecMeta(`${baseCode}:${bt.tool.key}:${cacheArgsKey(callArgs, ident, bt.tool.cache_scope ?? undefined)}`, bt.tool.cache_ttl, doExec);
                result = m.result;
                cachedHit = m.cached;
              } else {
                result = await doExec();
              }
            } catch (e) {
              threw = e instanceof Error ? e.message : String(e);
            }
            // SEGUNDA TENTATIVA para leitura que não respondeu.
            //
            // Medido em 3.807 chamadas: 17 aborts (0,45%), espalhados por SEIS
            // ferramentas — é lentidão esporádica do ORDS, não uma ferramenta
            // doente. Em 27/08 isso derrubou as duas facetas de `linha_tempo`
            // no mesmo segundo e o turno respondeu com dado de outra fonte.
            //
            // O retry mora AQUI e não no `executor` de propósito: cobre a
            // chamada inteira (inclusive a paginação, que tem controller e teto
            // próprios) e fica no mesmo lugar onde já se decide o que devolver
            // ao modelo. `deveTentarDeNovo` recusa tudo que não seja GET/HEAD.
            let tentativas = 1;
            while (
              threw &&
              deveTentarDeNovo({ metodo: bt.tool.method ?? "GET", erro: threw, tentativas })
            ) {
              tentativas += 1;
              onPasso?.("integracoes:retry", { tool: bt.tool.key, tentativa: tentativas, motivo: threw.slice(0, 80) });
              threw = null;
              try {
                result = await doExec();
              } catch (e) {
                threw = e instanceof Error ? e.message : String(e);
              }
            }
            const durationMs = Date.now() - t0;
            // Tool ESCOLHIDA + PARÂMETROS do modelo (redigidos) + cURL da chamada (segredos
            // redigidos) para o trace do admin/logs. ACUMULA em vez de emitir: uma tool com
            // loop faz até 24 requisições por chamada do modelo, e um passo por requisição
            // estourava o teto do trace — o passo sai consolidado no fim (consolidarChamadas).
            chamadasHttp.push({
              params: sanitizarBody(JSON.stringify(callArgs), paramsEscopo),
              status: result?.status ?? null,
              ms: durationMs,
              cache: cachedHit,
              curl: result?.request?.curl,
            });
            const registrar = (saida: unknown, ok: boolean, status: number | null, files: number, error: string | null) =>
              logToolRun({
                baseCode,
                conversationId: runMeta?.conversationId ?? null,
                toolKey: bt.tool.key,
                agentKey: agentKeyByTool.get(bt.toolId) ?? null,
                stepIndex,
                input: callArgs,
                request: result?.request ?? null,
                params: paramsEscopo,
                status,
                ok,
                output: saida,
                files,
                cached: cachedHit,
                durationMs,
                error,
              });

            if (threw || !result) {
              await registrar(null, false, null, 0, threw ?? "Sem resposta da API.");
              // Uma fonte que NÃO RESPONDEU é lacuna a declarar, não licença
              // para trocar de fonte calado. Com o erro técnico cru ("This
              // operation was aborted"), em 27/08 o modelo foi buscar em
              // `informacoes_pessoais_funcionais` e apresentou os dados ATUAIS
              // do colaborador como se fossem o histórico de cargos, sem avisar.
              if (threw && ehFalhaDeEspera(threw)) {
                return { erro: recadoDeFalhaDeEspera(bt.tool.name || bt.tool.key) };
              }
              return { erro: threw ?? "Falha na chamada à API." };
            }
            if (!result.ok) {
              await registrar(result.data, false, result.status, 0, `HTTP ${result.status}`);
              return { erro: `A API retornou HTTP ${result.status}.`, dados: result.data };
            }
            // Listas cacheáveis (estrutura, equipe): remove linhas duplicadas da API.
            // E se a IA passou `termo`, filtra por nome — devolve só os casamentos
            // (menos tokens). Sem termo, devolve a lista (já deduplicada).
            let dados = bt.tool.cache_ttl ? dedupItems(result.data) : result.data;
            const termo = typeof callArgs.termo === "string" ? callArgs.termo.trim() : "";
            if (termo) dados = filtrarPorTermo(dados, termo);
            // `nome`/`cidade` (estrutura, desde 15/12/2026) são filtrados pelo ORDS;
            // o filtro local repete a busca para a base cujo ORDS ainda não tem o
            // parâmetro (ignora e devolve a lista inteira). Só nas listas cacheáveis.
            if (bt.tool.cache_ttl && bt.tool.key.startsWith("estrutura_"))
              for (const k of ["nome", "cidade"])
                if (typeof callArgs[k] === "string" && (callArgs[k] as string).trim())
                  dados = filtrarPorTermo(dados, (callArgs[k] as string).trim(), { avisar: false });
            // "Nunca os próprios dados" (ex.: desligamento): tira as linhas do usuário
            // que a API por acaso devolveu (backstop do guard, que barra pedir a si).
            if (bt.tool.exclude_self) dados = filtrarProprioDosResultados(dados, String(ident.matricula ?? ""));
            // CANDIDATO na requisição de pessoal: a vaga dele, sem os valores.
            // A supressão anda junto do guard `processo_do_candidato` porque as
            // duas metades vêm da mesma regra ("pode ver a requisição do próprio
            // processo, não a remuneração") — separá-las deixaria a segunda
            // metade fácil de esquecer ao cadastrar a ferramenta.
            if (candidato && nomesDoGuard(bt.tool.guard).includes("processo_do_candidato")) dados = semRemuneracao(dados);
            // SEM PERMISSÃO DE SALÁRIO no cadastro de usuários: salário, remuneração, FGTS e
            // valores de folha saem de QUALQUER ferramenta, antes do log e do modelo.
            if (restritoSalario) dados = semSalario(dados, bt.tool.key);
            // Arquivos em base64 são extraídos (para o canal entregar) e o base64
            // é removido do que volta ao modelo.
            const { cleaned, files } = extractDocumentsFromResult(dados);
            if (sink && files.length) sink.push(...files);
            // Endpoint montado sobre tela APEX às vezes devolve o valor já renderizado
            // ('<span class="fa fa-check-circle"></span> Concluida'). O modelo precisa
            // de "Concluida" — a marcação gasta token e vira palavra no contexto. Depois
            // da extração de arquivos, para não tocar em documento HTML de verdade.
            // Credencial que a API devolve sem ninguém pedir (certificado + senha em
            // /documents/v1/emps) sai ANTES do log e antes do modelo.
            const seguro = redigirCredenciais(limparMarcacaoHtml(cleaned));
            await registrar(seguro, true, result.status, files.length, null);
            // 200 OK SEM REGISTROS é ausência de dado, e o envelope do ORDS
            // esconde isso: em 27/08 a apuração do ponto voltou com `count: 1`,
            // `hasMore: false` e `eventos: []` — cara de resposta saudável. O
            // assunto sumiu da resposta e o usuário só percebeu conferindo o
            // banco. Marca no MESMO padrão do `_truncado` do executor, para o
            // modelo declarar a lacuna em vez de omitir o assunto.
            const veredito = pareceVazio(seguro);
            if (veredito.vazio && seguro && typeof seguro === "object" && !Array.isArray(seguro)) {
              // A alternativa sai do CATÁLOGO, não de um mapa escrito à mão: as
              // ferramentas do mesmo módulo já são as vizinhas do assunto. E só
              // as SELECIONADAS deste turno entram — sugerir fora do conjunto
              // faz o modelo tentar chamar, falhar, e gastar mais uma ida.
              // `modules` mora no item do catálogo (`bt`), não no `RuntimeTool`.
              const comModulos = (b: typeof bt) => ({
                key: b.tool.key,
                name: b.tool.name,
                modules: b.modules,
              });
              const vizinhas = vizinhasDeModulo(
                comModulos(bt),
                selecionadas.map((e) => comModulos(e.bt)),
              );
              onPasso?.("integracoes:sem_registros", {
                tool: bt.tool.key,
                motivo: veredito.motivo,
                sugeridas: vizinhas.map((v) => v.key),
              });
              return {
                ...(seguro as Record<string, unknown>),
                _semRegistros: recadoDeVazio(bt.tool.name || bt.tool.key, vizinhas, {
                  idExato: buscaPorIdentificador(callArgs as Record<string, unknown>),
                }),
              };
            }
            return seguro;
          };
          // LOOP: o usuário pediu vários → o servidor itera e AGREGA num só
          // resultado (o modelo faz UMA chamada em vez de N). Sob "próprios" o loop
          // de matrícula/empresa é desligado (loopEscopo) — consulta é do próprio.
          const loop = loopEscopo;
          // (a) Período mês a mês: modelo informa from/to; itera cada mês.
          if (loop?.unit === "month") {
            // Mesma tradução do schema (`chaveDoModelo`): o modelo respondeu
            // com a chave saneada, não com o nome que a API usa.
            const inicio = loop.from ? String(modelArgs[chaveDoModelo(loop.from)] ?? "") : "";
            const fim = loop.to ? String(modelArgs[chaveDoModelo(loop.to)] ?? "") : "";
            const { lista, excedeu } = expandirMeses(inicio, fim || null, loop.max ?? 24);
            if (lista.length === 0) return { erro: `Preciso do mês (ou período) em ${loop.from}, no formato ISO AAAA-MM.` };
            const build = (a: Record<string, unknown>, iso: string) => {
              const c = { ...a, [loop.param]: iso };
              if (loop.from) delete c[loop.from];
              if (loop.to) delete c[loop.to];
              return c;
            };
            if (lista.length === 1) return await runOnce(build(modelArgs, lista[0]!.iso), 0);
            const meses: Array<Record<string, unknown>> = [];
            for (const [i, mes] of lista.entries()) meses.push({ competencia: mes.br, dados: await runOnce(build(modelArgs, mes.iso), i) });
            const periodo = `${lista[0]!.br} a ${lista[lista.length - 1]!.br}`;
            const avisoMes = excedeu ? { aviso: `Período longo: limitei aos primeiros ${lista.length} meses. Peça o restante em outra consulta.` } : {};
            // Achata numa lista só, com a competência como coluna: assim o resultado vira
            // um dataset consultável de verdade, em vez de `dados` virar JSON truncado.
            const planoMes = achatarLoop(meses.map((m) => ({ rotulo: String(m.competencia), dados: m.dados })), "Competência");
            if (planoMes.achatou) {
              return {
                periodo,
                itens: planoMes.itens,
                ...(planoMes.falhas.length ? { _falhas: planoMes.falhas } : {}),
                ...avisoMes,
              };
            }
            return { periodo, meses, ...avisoMes };
          }
          // (b) Lista de valores: a API aceita 1 por chamada; o modelo passa vários
          // no `param` e o servidor consulta cada um (ex.: várias matrículas).
          if (loop?.unit === "values") {
            const raw = modelArgs[chaveDoModelo(loop.param)];
            let valores = expandirValores(raw);
            // pessoa: lista vazia = o PRÓPRIO usuário (mantém a semântica de origem=pessoa —
            // Colaborador que não informa matrícula consulta a si). O guard valida cada valor.
            const pLoop = bt.tool.params.find((pp) => pp.nome === loop.param);
            if (valores.length === 0 && pLoop?.origem === "pessoa") {
              // Empresa de OUTRO sem matrícula: não vira consulta do próprio usuário (QA 16/12, turno 6).
              const recusa = mensagemEmpresaSemMatricula(bt.tool.params, modelArgs, ident);
              if (recusa) return { erro: recusa };
            }
            if (valores.length === 0 && pLoop?.origem === "pessoa" && ident.matricula) valores = [String(ident.matricula)];
            if (valores.length === 0) {
              // O loop é otimização p/ MÚLTIPLOS valores (separados por vírgula), não obrigação.
              // Se o param do loop é OPCIONAL (não `obrigatorio`), uma chamada SEM ele é válida
              // (a API aceita o filtro em branco = todos) → faz uma chamada única e a API decide.
              // Só EXIGE valor quando o param é marcado obrigatório. Ex.: listar colaboradores por
              // cargo numa tool cujo loop é sobre matrícula (opcional).
              if (pLoop?.obrigatorio) return { erro: `Informe ao menos um valor em ${loop.param}. Esta ferramenta EXIGE o filtro — NÃO tente contornar buscando a lista completa em outra ferramenta para depois iterar aqui: isso consome o turno inteiro e costuma estourar o limite. Se você não tem o valor, PERGUNTE ao usuário.` };
              return await runOnce(modelArgs, 0);
            }
            const max = loop.max ?? 20;
            const usados = valores.slice(0, max);
            if (usados.length === 1) return await runOnce({ ...modelArgs, [loop.param]: usados[0]! }, 0);
            const brutos: Array<Record<string, unknown>> = [];
            for (const [i, v] of usados.entries()) brutos.push({ valor: v, dados: await runOnce({ ...modelArgs, [loop.param]: v }, i) });
            const avisoVal = valores.length > max ? { aviso: `Muitos valores: consultei os primeiros ${max}.` } : {};
            const plano = achatarLoop(brutos.map((b) => ({ rotulo: String(b.valor), dados: b.dados })), rotuloDoLoop(loop.param));
            if (plano.achatou) return { itens: plano.itens, ...(plano.falhas.length ? { _falhas: plano.falhas } : {}), ...avisoVal };
            return { itens: brutos, ...avisoVal };
          }
          // (c) BATCH: a API aceita uma LISTA por vírgula, mas um request com MUITOS itens
          // estoura o limite de tamanho. O modelo passa todos; o servidor FATIA em lotes de
          // `max` (junta cada lote com vírgula) e faz UMA chamada por lote, agregando.
          if (loop?.unit === "batch") {
            const raw = modelArgs[chaveDoModelo(loop.param)];
            const valores = expandirValores(raw);
            if (valores.length === 0) {
              // Idem "values": só exige o param do loop quando ele é `obrigatorio`. Opcional e
              // sem valor → uma chamada única sem ele (a API decide); com valores → segue o batch.
              const pLoopB = bt.tool.params.find((pp) => pp.nome === loop.param);
              if (pLoopB?.obrigatorio) return { erro: `Informe ao menos um valor em ${loop.param}. Esta ferramenta EXIGE o filtro — NÃO tente contornar buscando a lista completa em outra ferramenta para depois iterar aqui: isso consome o turno inteiro e costuma estourar o limite. Se você não tem o valor, PERGUNTE ao usuário.` };
              return await runOnce(modelArgs, 0);
            }
            const size = Math.max(1, loop.max ?? 20);
            const MAX_LOTES = 20; // teto de chamadas do batch (protege o teto de 40/turno)
            const lotes: string[] = [];
            for (let i = 0; i < valores.length; i += size) lotes.push(valores.slice(i, i + size).join(","));
            const usados = lotes.slice(0, MAX_LOTES);
            if (usados.length === 1) return await runOnce({ ...modelArgs, [loop.param]: usados[0]! }, 0);
            const brutosB: Array<Record<string, unknown>> = [];
            for (const [i, lote] of usados.entries()) brutosB.push({ valor: lote, dados: await runOnce({ ...modelArgs, [loop.param]: lote }, i) });
            const avisoLote = lotes.length > MAX_LOTES ? { aviso: `Muitos itens: enviei os primeiros ${MAX_LOTES * size}. Peça o restante em outra consulta.` } : {};
            // No batch o rótulo é o lote inteiro (lista por vírgula) — não vira coluna útil;
            // achata sem rótulo para o dataset ficar com as colunas REAIS da API.
            const planoB = achatarLoop(brutosB.map((b) => ({ rotulo: "", dados: b.dados })), "");
            if (planoB.achatou) {
              return { itens: planoB.itens.map((l) => { const { "": _x, ...resto } = l as Record<string, unknown>; void _x; return resto; }), ...(planoB.falhas.length ? { _falhas: planoB.falhas } : {}), ...avisoLote };
            }
            return { itens: brutosB, ...avisoLote };
          }
          return await runOnce(modelArgs, 0);
        } catch (e) {
          return { erro: e instanceof Error ? e.message : String(e) };
        }
        })();
          // Anotações de SERVIDOR sobre o retorno (QA 16/12/2026): férias em dobro
          // calculadas aqui, e o recorte de situação dito com todas as letras.
          const _anotadoApi = anotarRecorteSituacao(anotarFeriasEmDobro(_brutoApi), args as Record<string, unknown>, bt.tool.params);
          /**
           * SQL COM COLUNA INVENTADA — O SERVIDOR TRAZ O CATÁLOGO JUNTO DO ERRO (QA de 18/12/2026).
           * Nos traces de 10–18/12, 50 dos 58 erros do `consultar_sql` foram ORA-00904 (coluna inexistente) e só 5 de
           * 47 turnos tinham lido o `sql_catalogo` antes; o modelo sondava com `SELECT * … ROWNUM<=1`, tentava de novo
           * e batia no teto de 9 passos (55 s, 330 mil tokens). Agora, no próprio passo do erro, as colunas válidas
           * dos objetos citados no SQL (até 3) vêm no retorno — a próxima tentativa já sai certa.
           */
          const _anotado = await (async () => {
            if (bt.tool.key !== "consultar_sql" || !tools.sql_catalogo?.execute) return _anotadoApi;
            const erro = _anotadoApi && typeof _anotadoApi === "object" && "erro" in (_anotadoApi as object)
              ? String((_anotadoApi as Record<string, unknown>).erro ?? "") : "";
            // Objeto RECUSADO pelo validador (dicionário do banco, tabela de origem): o que serve é a LISTA do que é
            // liberado — sem ela o modelo tenta ALL_VIEWS, PE_RESULTADO_APURACAO… e queima passos (QA 18/12, ponto).
            if (/n[aã]o (est[aá] )?liberad|dicion[aá]rio|n[aã]o permitid|objeto n[aã]o/i.test(erro)) {
              let lista: unknown = null;
              try { lista = await tools.sql_catalogo!.execute!({} as never, options as never); } catch { /* segue sem a lista */ }
              onPasso?.("sql_catalogo_automatico", { ...marca, objetos: ["(lista)"] });
              return lista ? { ...(_anotadoApi as Record<string, unknown>), _objetos_liberados: lista,
                _dica: "Esse objeto não é liberado. Escolha um dos _objetos_liberados (visões IA_ do assunto) e refaça a consulta." } : _anotadoApi;
            }
            if (!/ORA-00904|ORA-00942|invalid identifier|table or view does not exist/i.test(erro)) return _anotadoApi;
            const sql = String((args as Record<string, unknown>)?.sql ?? "").toUpperCase();
            const objs = [...new Set(sql.match(/\b(IA_[A-Z0-9_]+|VW_[A-Z0-9_]+|SIT_FUNC)\b/g) ?? [])].slice(0, 3);
            if (!objs.length) return _anotadoApi;
            const colunas: Record<string, unknown> = {};
            for (const o of objs) {
              try { colunas[o] = await tools.sql_catalogo!.execute!({ objeto: o } as never, options as never); }
              catch { /* sem catálogo deste objeto: segue com os outros */ }
            }
            onPasso?.("sql_catalogo_automatico", { ...marca, objetos: objs });
            return { ...(_anotadoApi as Record<string, unknown>), _colunas_validas: colunas,
              _dica: "Coluna ou objeto inexistente. Use SOMENTE as colunas de _colunas_validas (nomes exatos) e refaça a consulta UMA vez." };
          })();
          /**
           * FALHOU, MAS HÁ OUTRO CAMINHO (QA de 16/12/2026): "requisições de desligamento da W3haus"
           * chamou requisicoes_req_desligamento, levou 403 e a resposta parou em "acesso negado"
           * (causa achada em 17/12: o handler usa `informacoes_funcionais_cad`, sinônimo que faltava
           * nos esquemas API_*; o ORDS devolve ORA-00942 como 403) — com a consulta pronta da MESMA
           * tela do app 200 disponível no SQL da base. O erro passa a apontar o desvio.
           */
          const _bruto = _anotado && typeof _anotado === "object" && "erro" in (_anotado as object)
            && tools.sql_catalogo && tools.consultar_sql && !/^(sql_catalogo|consultar_sql)$/.test(bt.tool.key)
            ? { ...(_anotado as Record<string, unknown>), _alternativa:
                "Esta fonte falhou. Antes de desistir, procure a mesma informação nas CONSULTAS PRONTAS do Portal do " +
                "Operador: sql_catalogo com consultas=S, depois consulta=<id> e consultar_sql com os filtros da tela." }
            : _anotado;
          // Um passo por CHAMADA DO MODELO, não por requisição: o loop mês a mês vira
          // `{ requisicoes: 12, valores: [...] }` em vez de 12 linhas iguais no log.
          const infoCurl = consolidarChamadas(bt.tool.key, chamadasHttp);
          if (infoCurl) onPasso?.("integracoes:curl", { ...marca, ...infoCurl });
          // Lista com AÇÃO declarada (ex.: aprovações pendentes) → cartão
          // clicável, para a pessoa não ter de reler os números na tela e
          // redigitá-los. O cartão é oferta: quem autoriza é a rota /api/v1/acao,
          // que revalida cada id com os mesmos guards desta ferramenta.
          if (runMeta?.cartoes && ehAcaoEmLista(bt.tool.acao_em_lista)) {
            try {
              const cartao = montarCartaoAcao(_bruto, bt.tool.acao_em_lista, bt.tool.key);
              if (cartao) {
                runMeta.cartoes.push(cartao);
                onPasso?.("acao_em_lista", { ...marca, tool: bt.tool.key, acao: cartao.tool, itens: cartao.itens.length });
              }
            } catch (e) {
              // Cartão é conveniência: se a declaração estiver torta, a resposta
              // em texto continua valendo. Nunca derrubar a consulta por causa dele.
              console.warn(`[acao-lista] ${bt.tool.key}: ${e instanceof Error ? e.message : String(e)}`);
            }
          }
          /**
           * TITULAR DIVERGENTE — trava de servidor.
           *
           * A pergunta nomeou alguém e o retorno é de OUTRA pessoa: a matrícula
           * está errada. Aconteceu duas vezes em dois dias, e na segunda o
           * modelo trocou o titular no meio da resposta em vez de parar.
           *
           * O aviso vai DENTRO do resultado, junto dos dados — o modelo não tem
           * como não ler. E não gravamos isso como aprendizado: seria ensinar o
           * ranqueamento com uma consulta errada.
           */
          const divergencia = question?.trim() ? conferirTitular(question, _bruto) : null;
          if (divergencia) {
            onPasso?.("titular_divergente", { ...marca, tool: bt.tool.key, pedido: divergencia.pedido, veio: divergencia.veio });
            /**
             * O AVISO NÃO PODE PULAR A PODA.
             *
             * Este ramo devolvia `_bruto` direto, escapando de
             * `injetarDatasetComRelato` — sem amostragem, sem registro de
             * dataset e sem a rede de 400 KB. Em produção (19/08/2026) uma
             * consulta de empresa inteira voltou com **92.736.823 bytes** e o
             * provedor derrubou o turno com "exceeded your current quota".
             *
             * A divergência de titular é exatamente o caso em que a consulta
             * saiu larga demais — o ramo que mais precisa de poda era o único
             * sem ela.
             */
            const { saida: podada, relato } = injetarDatasetComRelato(datasets, _bruto);
            if (relato) onPasso?.("tool_result", { ...marca, tool: bt.tool.key, ...relato });
            const base = podada && typeof podada === "object" && !Array.isArray(podada) ? (podada as Record<string, unknown>) : { dados: podada };
            return { ...base, _titular_divergente: avisoDivergencia(divergencia) };
          }
          // APRENDIZADO: registra que ESTA ferramenta resolveu ESTA pergunta.
          // Sem `await` — se a gravação falhar ou demorar, a pessoa não pode nem
          // perceber. Só uso com efeito, nunca a oferta: a lista oferecida é o
          // que se quer corrigir, e ensinar com ela seria copiar o erro.
          if (question?.trim() && !(_bruto as { erro?: unknown })?.erro) {
            void registrarUsoTool(db, baseCode, bt.tool.key, question);
          }
          const { saida, relato } = injetarDatasetComRelato(datasets, _bruto);
          if (relato) onPasso?.("tool_result", { ...marca, tool: bt.tool.key, ...relato });
          return saida;
        })();
        // Guarda a PROMESSA (não o resultado) já aqui, ANTES do await: chamadas IDÊNTICAS
        // em PARALELO no mesmo passo (Gemini 3 re-emitindo function calls em rajada)
        // compartilham este resultado em vez de baterem N× na API. O set é síncrono logo
        // após criar a promessa, então a 2ª chamada do mesmo passo já a encontra.
        if (chaveDedup) dedupTurno.set(chaveDedup, _promessa);
        return await _promessa;
      },
    });
  }

  if (Object.keys(tools).length === 0) {
    onPasso?.("integracoes", { resultado: "sem tools", motivo: "nenhuma ferramenta sobrou após os filtros de acesso/recorte" });
    // A pendência de conta sobrevive ao "sem tools": quando as ÚNICAS
    // ferramentas do assunto eram as pessoais, é justamente aqui que o usuário
    // precisa ouvir que basta conectar.
    return { tools: {}, capabilities: avisoContaPendente(precisaConectar), agentPrompt: "", precisaConectar };
  }

  // O breakpoint de cache das ferramentas NÃO fica mais aqui. Ficava na última
  // ferramenta de INTEGRAÇÃO, mas a rota monta depois dela as de formulário,
  // visuais, convite, coleta, consulta e troca de fonte — todas ficavam fora do
  // prefixo cacheado, e é por isso que o modelo do loop lia só 14,2%.
  // Agora quem marca é `marcarCacheDeTools`, sobre a lista COMPLETA, em
  // `route.ts` (e nas demais rotas de chat).

  // Nota de capacidades para o system prompt (ajuda a rotear documentação × API).
  const especialidades = elegiveis
    .filter((a) => (links ?? []).some((l) => l.agent_id === a.id && curated.has(l.tool_id)))
    .map((a) => `- ${a.name}: ${a.description}`)
    .join("\n");
  // `let` porque o corte de cobertura abaixo precisa zerá-lo junto com as tools.
  let capabilities =
    profileNote +
    (restritoSalario
      ? "PERMISSÃO DE SALÁRIO: este usuário NÃO pode ver salário, remuneração, FGTS nem valores de folha " +
        "(regra do cadastro de usuários do sistema). Esses campos são retirados das consultas. Se ele perguntar, " +
        "diga que o perfil dele não tem acesso a valores de salário — NUNCA diga que o salário está zerado, " +
        "vazio ou não preenchido. Os demais dados (cargo, admissão, situação, quantidades) seguem normais. "
      : "") +
    "Você tem FERRAMENTAS para consultar dados reais do sistema do usuário. Decida sozinho a melhor fonte: " +
    "use as FERRAMENTAS para dados/registros específicos (nunca invente valores) e a DOCUMENTAÇÃO para " +
    "dúvidas de uso, conceitos e como-fazer. Você pode COMBINAR as duas quando ajudar — ex.: trazer o dado " +
    "real por uma ferramenta e explicar o procedimento pela documentação na mesma resposta. " +
    "Quando o usuário pede um DADO/registro e existe ferramenta para isso, CHAME a ferramenta — NÃO responda com o " +
    "caminho/menu do sistema nem mande extrair manualmente. O sistema já valida o acesso do usuário DENTRO da consulta: " +
    "NUNCA recuse por 'segurança', 'acesso' ou 'limitação'; se não puder, é o sistema que recusa na chamada, não você." +
    (sink
      ? " Quando uma ferramenta retornar um ARQUIVO, ele é entregue ao usuário automaticamente — apenas confirme na resposta, sem descrever bytes."
      : "") +
    (especialidades ? `\nEspecialidades disponíveis:\n${especialidades}` : "") +
    (promptsFerramentas.length ? `\n\n${promptsFerramentas.join("\n\n")}` : "") +
    // Conta pessoal CONECTADA: o agente passa a escrever para terceiros em nome
    // da pessoa, e aí quem assina e qual é o contato deixam de ser detalhe.
    (credencialPessoal && meusDados?.length ? `\n\n${blocoAssinatura(meusDados)}` : "") +
    avisoContaPendente(precisaConectar);

  // Persona especializada: o agente ELEGÍVEL de maior prioridade COM prompt e
  // ≥1 tool habilitada. Vira a seção "Especialização". Agentes só de tools
  // (prompt vazio, ex.: o agente de gestor) não sobrescrevem a persona.
  const agentePersona = elegiveis
    .filter((a) => a.system_prompt?.trim() && (links ?? []).some((l) => l.agent_id === a.id && curated.has(l.tool_id)))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))[0];
  const agentPrompt = agentePersona?.system_prompt?.trim() || "";

  // ── ARQUIVOS (bytes) ────────────────────────────────────────────────────
  // Salvar no OneDrive e trazer arquivo da nuvem para o anexo do chat. Não
  // passam pelo executor genérico: um manda corpo CRU e o outro RECEBE bytes,
  // e o executor só fala JSON nos dois sentidos. Só entram com conta conectada.
  if (credencialPessoal) {
    try {
      const { tokenDoUsuario } = await import("./user-token");
      const r = await tokenDoUsuario({
        credentialId: credencialPessoal,
        pessoa: chavePessoa,
      });
      if (r.ok) {
        const { graphFileTools } = await import("./graph-file-tools");
        // Os arquivos gerados em turnos ANTERIORES desta conversa. Sem eles,
        // `ms_email_enviar_arquivo` e `ms_arquivo_salvar` só existiam no turno
        // em que o arquivo nasceu — e "faça um PPT" e "manda por e-mail" são
        // sempre turnos diferentes. Metadado só: os bytes vêm sob demanda,
        // depois que o modelo escolher, para não fazer todo turno da conversa
        // pagar o download de arquivos que ninguém vai enviar.
        const { arquivosDaConversa, baixarArquivoDaConversa } = await import("@/lib/chat/arquivos-conversa");
        const anteriores = runMeta?.conversationId
          ? await arquivosDaConversa(runMeta.conversationId)
          : [];
        const extras = graphFileTools({
          gerados: sink ?? [], token: r.token, anexar: anexarArquivo,
          anteriores, baixar: baixarArquivoDaConversa,
          identity, baseCode,
        });
        for (const [k, v] of Object.entries(extras)) tools[k] = v;
        if (Object.keys(extras).length) onPasso?.("integracoes:arquivos_ms", { tools: Object.keys(extras) });
      }
    } catch (e) {
      // Nunca derruba o turno: sem estas duas o chat continua inteiro.
      onPasso?.("integracoes:arquivos_ms", { erro: e instanceof Error ? e.message : String(e) });
    }
  }

  /**
   * O CATÁLOGO COBRE ESTE ASSUNTO? Última conferência antes de entregar.
   *
   * A seleção acima é toda por similaridade, e similaridade não distingue
   * assunto de domínio: "atestados do colaborador 23087" trazia
   * `consultar_feedback` a 0,686 — acima do piso, portanto com confiança — num
   * catálogo que não tem NENHUMA ferramenta de atestado. Ver `cobertura.ts`
   * para as três heurísticas baratas que testei antes e por que nenhuma serve.
   *
   * Quando não cobre, a regra do dono é não anunciar nada: corta as ferramentas
   * e deixa o RAG responder. Ele não precisa saber como o cardápio é montado —
   * precisa da resposta que a documentação tem.
   *
   * Só entra em turno que de fato ganhou ferramenta de integração; e falha
   * ABERTA (`indefinido`), porque conferência que derruba turno é pior que a
   * falha que ela evita.
   */
  const _chaves = Object.keys(tools);
  if (_chaves.length && question?.trim()) {
    // Pela NOTA do ranking, e o juiz lê TODAS (até `MAX_CANDIDATAS`): antes lia
    // as 6 primeiras na ordem de montagem (QA de 15/12/2026, turnos 2 e 8).
    const candidatas = ordenarCandidatasPorRanking(
      _chaves
        .map((k) => ctx.tools.find((b) => b.tool.key === k))
        .filter((b): b is (typeof ctx.tools)[number] => !!b)
        .map((b) => ({ key: b.tool.key, name: b.tool.name, description: b.tool.description })),
      diag.ranking,
    );
    if (candidatas.length) {
      const cob = await catalogoCobre(question, candidatas, continuacao === true);
      onPasso?.("integracoes:cobertura", {
        cobre: cob.cobre, qual: cob.qual, indefinido: cob.indefinido, candidatas: candidatas.length,
        // As que o juiz de fato leu — sem isto, "não cobre" não tem como ser auditado.
        lidas: candidatas.slice(0, MAX_CANDIDATAS).map((c) => c.key),
      });
      if (!cob.indefinido && !cob.cobre) {
        // As ESSENCIAIS saem TAMBÉM, e essa é a mudança que importa.
        //
        // Antes elas eram preservadas "porque não foram escolhidas por
        // similaridade". Mas é exatamente por isso que precisam sair: quando o
        // catálogo não cobre o assunto, as seis `always_include` são as ÚNICAS
        // que sobram — e nenhuma foi pedida. Foi assim que "excel" recebeu
        // `estrutura_empresas` e a chamou.
        //
        // EXCEÇÃO: o SQL. `consultar_sql`/`sql_catalogo` não são ferramentas de
        // UM assunto — são a consulta genérica ao banco (visões IA_* com o
        // acesso de quem pergunta). O juiz compara o assunto com a descrição e
        // dizia "não cobre" para posições orçadas, processo seletivo e ações
        // trabalhistas: o turno ficava sem ferramenta e o modelo inventava o
        // número (QA de diretor, 16/12/2026, perguntas 4 e 6). Em pedido de
        // dado elas ficam; quem decide se a visão existe é o `sql_catalogo`.
        const ficam = precisaDadosTurno !== false ? _chaves.filter((k) => SQL_GENERICO.has(k)) : [];
        for (const k of _chaves) if (!ficam.includes(k)) delete tools[k];
        if (ficam.length) {
          onPasso?.("integracoes:cobertura_sql", { ficam });
        } else {
        // ── E O TEXTO SAI COM ELAS ────────────────────────────────────────
        //
        // `capabilities` diz "Você tem FERRAMENTAS para consultar dados reais…
        // CHAME a ferramenta". Deixá-lo depois de apagar as ferramentas entrega
        // ao modelo uma instrução que o PRÓPRIO PAYLOAD desmente: ele lê a
        // lista de tools e vê que está vazia.
        //
        // É a única contradição do prompt que o modelo consegue verificar
        // sozinho dentro do turno — e instrução desmentida pelo payload é
        // instrução desacreditada. Medido em 24/08: em 19 turnos sem NENHUMA
        // chamada a resposta afirma ter consultado o sistema ("fiz a consulta
        // diretamente na nossa ferramenta de integração"), que é exatamente o
        // comportamento que um prompt assim convida.
        //
        // O aviso de conta pendente SOBREVIVE: quando as únicas ferramentas do
        // assunto eram as pessoais, é aqui que a pessoa precisa ouvir que basta
        // conectar. É o mesmo critério da linha 1207.
        capabilities = avisoContaPendente(precisaConectar);
        // Pedido de DADO que ficou sem ferramenta: sem esta linha, o modelo
        // respondia com tabela inventada (QA 15/12/2026, turnos 2 e 8). A trava
        // de saída (`dados-sem-fonte.ts`) é a garantia; isto evita chegar nela.
        if (precisaDadosTurno)
          capabilities = [
            capabilities,
            "Neste turno NÃO há consulta de dados disponível. NÃO apresente números, nomes, listas ou tabelas como " +
              "se fossem dados do sistema. Se a documentação não responder, diga em uma frase que não conseguiu " +
              "consultar esse dado.",
          ].filter(Boolean).join("\n\n");
        }
      }
    }
  }

  onPasso?.("integracoes", { resultado: "tools montadas", tools: Object.keys(tools), recorte: recorte.map((m) => m.modulo) });
  const _sel = diag.selecao;
  if (_sel?.fraco) onPasso?.("integracoes:selecao_fraca", { top_sim: Number(_sel.topSim.toFixed(3)), piso: Number(_sel.piso.toFixed(3)), tools: _sel.keys });
  /**
   * O RANKING COM AS NOTAS — sempre, não só quando a seleção é fraca.
   *
   * `selecao_fraca` acima só dispara quando nem a melhor ferramenta alcançou o
   * piso absoluto. Mas o erro que mais interessa acontece no turno SAUDÁVEL:
   * `topSim` alto, piso satisfeito, e mesmo assim a ferramenta certa ficou
   * atrás da errada. Esse turno nunca gravou nota nenhuma.
   *
   * `ranking` traz as cortadas junto com as ofertadas (ver `TOP_RANKING` em
   * `tool-narrow.ts`), que é o que permite responder, depois, contra o
   * gabarito: a certa estava em 2º (conserta com desempate) ou em 40º
   * (conserta com embedding)?
   *
   * O passo é próprio, e não um campo de `integracoes`, porque `podarInfo`
   * corta CAMPO a campo por tamanho (`trace-limits.ts:59`): pendurado no passo
   * gordo, o ranking seria o primeiro a ser podado — justamente por ser o
   * maior. Sozinho, cabe com folga (915 chars contra teto de 4.000).
   *
   * `piso` só existe quando a seleção passou pelo caminho semântico; no
   * multi-faceta o corte é por faceta e não há um piso único. Vai `null` em vez
   * de um número inventado — o ranking é o que vale nos dois casos.
   */
  if (diag.ranking?.length) {
    onPasso?.("integracoes:ranking", {
      rank: diag.ranking,
      piso: _sel ? Number(_sel.piso.toFixed(3)) : null,
      adaptativo: _sel?.adaptativo ?? null,
      ofertadas: Object.keys(tools).length,
    });
  }
  return {
    tools,
    capabilities,
    agentPrompt,
    agentName: agentePersona?.name ?? null,
    essenciais,
    selecaoFraca: _sel?.fraco ? { topSim: _sel.topSim, keys: _sel.keys } : null,
    // Assuntos que o classificador reconheceu. Dois módulos = pedido com duas
    // partes — o sinal que impede o gate de "qual delas?" de obrigar o usuário a
    // escolher entre metades do próprio pedido.
    modulos: recorte.map((m) => (m.submodulo ? `${m.modulo}/${m.submodulo}` : m.modulo)),
    meusDados,
    precisaConectar,
    paramsPorTool,
    precisaDados: precisaDadosTurno,
  };
}
