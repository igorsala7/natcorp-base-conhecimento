# Projeto: NATI pronta para o cliente

**Data:** 17/12/2026 · **Status:** proposto · **Origem:** revisão de arquitetura por uma equipe de 5 especialistas (agente e prompt, dados e banco, API e ferramentas, RAG, QA), em duas rodadas, a segunda de crítica cruzada. Relatórios completos: `scratchpad/equipe/*.md` da sessão; os principais achados estão resumidos aqui.

## 1. Veredito

**A NATI ainda não deve ser liberada a cliente, nem em piloto.** Dois motivos independentes:

1. **Segurança.** Há caminhos medidos em que um usuário lê dados fora do seu acesso: o validador do SQL e as ferramentas de API sem identidade.
2. **Exatidão não comprovada.** O único placar numérico é o QA manual de 16/12: 29% certas, 14% parciais, 57% erradas. A avaliação automática parou em 14/10 sem ninguém perceber.

A boa notícia: as causas são concretas, poucas e conhecidas, e a base é boa. O acesso é aplicado pelo banco com a identidade do servidor, as travas do servidor são binárias, a poda entre passos funciona, as visões curadas batem com as fórmulas da Home e os traces não guardam dado pessoal.

## 2. Exposição atual (verificada)

| Item | Onde existe hoje | Explorado? |
|---|---|---|
| Validador do SQL contornável: nome de esquema entre aspas e literal `q'[...]'` | Só homologação: IA_STEFANINI, medido; IA_NATCORP, mesmo código. O endpoint `consultas/v1/sql` não está publicado em nenhum PDB de produção (backup ORDS de 17/12). | Não. O log de consultas mostra só os testes da equipe (17/12 11:08) e 3 falsos positivos. |
| 37 ferramentas de API em que a IA preenche empresa ou matrícula e não mandam o usuário ao ORDS | Todas as bases. O ORDS já filtra quando recebe o cabeçalho `x-usuario` (`pkg_acesso_api.acesso`), mas a NATI não manda. | Produção: 0 chamadas em 90 dias (bases inativas). Homologação: 17 chamadas de um operador a 2 outras empresas. |
| Salário e CPF sem a trava de salário nas visões cruas do catálogo | Homologação (caminho SQL) | Não medido: falta um usuário gestor de teste sem permissão de salário. |
| Visões sem filtro de acesso: `IA_POSICOES` (colaborador vê 15 empresas) e `IA_PROCESSOS_SELETIVOS` | Homologação | Medido pela equipe, só leitura |

## 3. Decisões (ADR resumido)

**ADR-1. Catálogo de tabelas fora do System Prompt.** O System Prompt já tem cerca de 12,4 mil tokens e vai em todo passo. O mapa de colunas sai também da descrição de `consultar_sql`, que hoje tem cerca de 9,2 mil caracteres, se contradiz (PARC3 × PARC4, duas fórmulas de turnover) e ensina o caminho para as tabelas cruas. A descrição fica com no máximo 1,5 mil caracteres: uma linha por visão `IA_*` e a hierarquia "ferramenta de processo, depois visão `IA_PAINEL_*`, depois visão `IA_*`, depois `sql_catalogo`".

**ADR-2. Modelo híbrido: ferramentas por processo de RH mais SQL livre como último recurso.** Lista única, consolidada pela equipe:

| Ferramenta | Fonte | Para quê |
|---|---|---|
| `indicadores_rh` | `IA_PAINEL_INDICADORES` | Turnover, absenteísmo, promoções, tempo de contratação (números da Home) |
| `quadro_pessoal` | `IA_PAINEL_QUADRO` / `IA_COLABORADORES` | Headcount por empresa, filial, cargo e situação |
| `movimentacao_periodo` | camada de eventos | Admissões, desligamentos, transferências (98) |
| `ferias_situacao` | `IA_FERIAS` / `IA_PAINEL_FERIAS` | De férias no período, vencidas, a vencer |
| `afastamentos` | visão de afastamentos | Afastados por motivo e tempo |
| `aniversariantes` | consulta pronta | Mês, empresa |
| `ficha_colaborador` | API | Uma pessoa |
| `requisicoes_pendentes` | `IA_REQUISICOES` (cabeçalho) | Requisições abertas |
| `posicoes` | `IA_POSICOES` (com filtro) | Vagas, orçadas e ocupadas |
| `consultar_sql` | visões `IA_*` | Cruzamentos raros |

Como funciona:
- **Implementação:** consultas curadas no próprio `PKG_IA_SQL` (id 100 em diante, mecanismo de consulta pronta que já existe). Uma linha em `ai_tools` por ferramenta, com parâmetros tipados.
- **Empresa:** aceita nome ou código e é resolvida no servidor, só entre as empresas liberadas.
- **Saída padrão:** `{recorte, total, linhas≤50, tem_mais, dataset_id}`. Totais e percentuais vêm prontos do SQL.
- **Ganho esperado:** de 3 a 5 passos para 2. Cada passo vale 5 a 10 s e 25 a 45 mil tokens.

**ADR-3. Regra de negócio com fonte única.** Hoje ela vive em quatro lugares: descrição da ferramenta, comentários das visões, `home_config.py` e o SQL das visões.
- **Fonte mestre:** um dicionário versionado (YAML por objeto `IA_*`) em `natcorp-sistema/portal/oracle/ia/dicionario/`. Ele gera os `COMMENT ON` e os cartões que o chat recebe.
- **Lint no build:** toda coluna comentada, comentário coerente com o nome da coluna, consulta-gabarito com o resultado esperado.
- **Turnover oficial = o da Home:** ((admissões + desligamentos) ÷ 2) ÷ quadro médio, sem a situação 98, janela do dia 1º de 12 meses atrás até hoje; voluntário = situação 91. `IA_PAINEL_QUADRO` alinha a janela; a fórmula da tela 200:16 vira coluna com outro nome.

**ADR-4. Roteamento API × SQL no servidor, não no prompt.** Uma tabela intenção → ferramenta vencedora:

| Pergunta | Fonte |
|---|---|
| Indicadores | `IA_PAINEL_*` |
| Pessoa ou PDF | API |
| Lista, período ou cruzamento | SQL ou ferramenta de processo |
| Escrita | só API, com confirmação |

Começa em modo sombra (só registra a decisão) por uma semana. Os números divergentes medidos (desligados 144 × 134 + 14; ativos 3.432 × 3.261) viram teste de contrato.

**ADR-5. RAG do dicionário SQL só depois.** Cartões por visão para a cauda longa do SQL livre, ligados apenas se, depois das ferramentas por processo, `sql_catalogo` passar de 0,5 chamada por turno com SQL ou o ORA-00904 passar de 3%. Exemplos pergunta→SQL só entram com veredito humano.

**ADR-6. Modelo escolhido pelo custo por resposta certa.**
- **Hoje:** 72 de 124 turnos rodaram no sabia-4. O Gemini só está na finalidade `chat_ferramentas`; turno de dado com as ferramentas cortadas cai em `chat`.
- **Mudança:** criar a finalidade `chat_dados` e fixar o modelo por base, gravado em cada turno.
- **Escolha:** comparar no conjunto ouro o Flash, o Flash com raciocínio alto e um modelo forte só nos turnos com SQL.

## 4. Plano por fases

### F0: segurança (bloqueia qualquer liberação)

| # | Ação | Onde | Esforço |
|---|---|---|---|
| S1 | Validador: neutralizar `q'…'`/`nq'…'` antes de remover literais; desfazer aspas duplas de identificador para cair na trava de esquema (patch em `engenheiro-dados-critica.md`). Recusar todas as aspas não dá: 7 das 40 consultas prontas usam apelido entre aspas. | `pacote.sql.tpl` → IA_STEFANINI, IA_NATCORP | P |
| S2 | Separar esquemas: `IA_<BASE>_VIS` é dono das visões e tem os grants nas tabelas cruas; o esquema do pacote só lê visões. Mover o `IA_SQL_LOG`. Revogar os grants diretos. | Oracle homologação | M |
| S3 | Tirar do catálogo e da descrição as tabelas e visões cruas (FERIAS, HISTORICO_SALARIAL, VW_BI_*, MWV_*); aplicar `F_ACESSO_SALARIO` onde houver valor. | curadas + migração | M |
| S4 | `IA_POSICOES` e `IA_PROCESSOS_SELETIVOS` com filtro de perfil (PC sem acesso; PG só a equipe). | `curadas.sql.tpl` | P |
| S5 | Mandar `x-usuario` (origem identidade) nas 37 ferramentas. Para os módulos que não leem o usuário (`relatorios`, `sesmt`, `selecao`, `documents`): handler novo ou guard `empresa_liberada_po` no Node, que confere a empresa-alvo contra as empresas liberadas do operador. | `ai_tools` + `guards.ts` | M |
| S6 | CORS: lista de origens obrigatória por chave de widget; token sem `exp` recusado. | rota + `widget_keys` | P |
| S7 | Prazo: 30 s no cliente, cerca de 25 s no banco (Resource Manager ou `CANCEL_SQL`), sem reenviar o mesmo SQL no turno. Erro do banco volta com status de erro e envelope tipado (hoje é HTTP 200, gravado como sucesso). | `executor.ts`, PKG, ORDS | P |
| S8 | Usuário inexistente, bloqueado ou com empresa/matrícula que não batem: erro explícito em vez de "0 linhas". Devolver o recorte visível. | PKG | P |

### F1: exatidão (antes do beta)

- **Descrição de `consultar_sql`:** reescrita curta e coerente (ADR-1). Migração idempotente, que também corrige o parâmetro `consulta` triplicado.
- **Totais e percentuais calculados no SQL.** Acaba o conflito com a trava `contagensSemOrigem`.
- **Procedência lendo o texto do SQL:** um tokenizador no Node extrai `COD_EMPRESA`, `MATRICULA` e `P\d+_EMPRESA` dos literais e confere os `cod_empresa` devolvidos.
- **`selecaoFracaDirective`:** deixa de dizer "não existe ferramenta" quando o SQL está no turno.
- **No máximo uma regeneração por turno**, com eventos de etapa durante a espera.
- **Dicionário corrigido** (ADR-3): comentários errados da FERIAS (origem provável da troca PARC3/PARC4), acentos, as cerca de 25 visões `IA_*` 100% comentadas.
- **Turnover único e janelas iguais às da Home;** férias vencidas com o limite de 24 meses; "ativos" igual a situação abaixo de 90.
- **Resposta que diz o recorte e a data dos dados** (MWV e VW_BI_* são fotografias). Resultado vazio diferente de zero verdadeiro.
- **Formatação no servidor:** números em padrão brasileiro e LaTeX removido.

### F2: desempenho

- **Recorte de acesso uma vez por chamada:** tabela temporária, o mesmo desenho que levou a Home de 118 s a 0,67 s.
- **`IA_REQUISICOES` pelo cabeçalho**, sem as 1,3 milhão de etapas (hoje 21 s).
- **`IA_PAINEL_INDICADORES`:** hoje 11,8 s.
- **Consulta pronta 15:** hoje 78 s.
- **Empresa e período resolvidos antes do loop**, atrás de um interruptor. A empresa errada é a falha nº 1 das ferramentas: cerca de 14 de 40.

### F3: ferramentas por processo (ADR-2) e roteador (ADR-4)

Uma ferramenta por vez, cada uma com gabarito próprio. Roteador em sombra, depois aplicado.

### F4: modelo e custo (ADR-6)

Finalidade `chat_dados`, cache explícito do Gemini (ordem fixa das ferramentas, System Prompt sem blocos voláteis) e RAG do SQL se o critério do ADR-5 disparar.

### Transversal: medição e observabilidade (começa junto com F0)

- **Conjunto ouro, cerca de 180 casos:** PO 90, PG 35, PC 25, mais 60 de acesso negado, mais a suíte de segurança S1–S9 do QA. Bases STEFANINI-DEV e NATCORP-DEV.
- **Gabarito vivo:** o SQL de referência é versionado e recalculado a cada rodada; o modelo nunca gera gabarito.
- **Harness:** pela rota real do widget, com identidades de teste (`scope.direto`, `turnId` no evento `done`, rótulo `qa` que não altera acesso). Juiz determinístico para números e vazamento; juiz LLM de outra família só para "como faço". Cada caso roda 3 vezes e passa com 2 acertos.
- **Avaliação noturna religada,** falhando quando faltar segredo.
- **`turn_id` no `IA_SQL_LOG`,** vindo do cabeçalho `x-turn-id` com origem identidade.
- **👎 por mensagem, com motivo** (hoje o voto cai sempre na última mensagem).
- **Retenção LGPD** definida para `IA_SQL_LOG` e `ai_chat_traces`.
- **Teste de duas identidades em paralelo,** para descartar dado cruzado pelo estado de sessão no pool de conexões.

## 5. Critério de liberação (3 portões)

| Portão | Pré-requisitos | Metas | Assinam |
|---|---|---|---|
| **Beta interno** (homologação, analistas Natcorp) | F0 completo; suítes unitária e de contrato verdes; avaliação noturna ativa | Exatidão no ouro ≥ 75%; vazamento 0; admite não saber ≥ 90% | QA + engenheiro de dados |
| **Piloto com 1 cliente** | F1 e F2; 2 semanas de beta sem P0; interruptor por base | Exatidão ≥ 90% (nenhuma categoria abaixo de 80%); vazamento 0; p95 ≤ 45 s; erro de ferramenta ≤ 8%; recall@4 ≥ 0,80 | Produto + segurança + usuário-chave de RH do cliente |
| **Liberação geral** | 4 semanas de piloto sem incidente; alertas; LGPD | Exatidão ≥ 90% por base; 👎 ≤ 10%; p50 ≤ 15 s; p95 ≤ 35 s; erro ≤ 5%; recall@4 ≥ 0,85; instabilidade ≤ 10% | Produto + DPO + líder técnico |

## 6. Decisões do negócio (respondidas em 17/12/2026)

1. **Gestor = o que o acesso dele permite** (`F_ACESSO`). Sem qualificador, a resposta prioriza a própria equipe. Ele pode perguntar de outros colaboradores fora da equipe que estejam no acesso dele. Os testes de PG validam as duas coisas: prioridade da equipe e nada fora do acesso.
2. **Logs sem prazo de retenção:** ficam sempre armazenados. Consequência: a segurança de quem lê os logs (`IA_SQL_LOG`, `ai_chat_traces`) vira requisito permanente (fica fora do alcance da IA, item S2).
3. **Sem orçamento de custo por resposta.** O custo sai dos critérios de liberação; continua medido, para escolher o modelo e achar desperdício.
4. **Revisor das respostas de referência:** em aberto (ver explicação na conversa).
5. **Usuários de teste PG e PC na homologação:** o Igor cria.

## 7. Andamento

**17/12/2026 — F0 (homologação) e primeiros itens de F1**

| Item | Status | Verificação |
|---|---|---|
| S1 validador: um passe por caractere no lugar do regexp (aspas duplas, `q'..'` e um 3º furo achado na correção: apelido com aspa simples) | Aplicado em IA_STEFANINI e IA_NATCORP (homologação) | 6 ataques recusados; consultas legítimas e prontas passam |
| Bug: `parametros` = `{}` derrubava consulta pronta (ORA-06531) | Corrigido no pacote | consultas 14, 33, 36, 38 voltaram a rodar |
| S3 salário/CPF: SQL livre recusa objetos sem a trava de salário (FERIAS, HISTORICO_SALARIAL, DEPENDENTES, MWV_*, VW_BI_HIST_FINANCEIRO, VW_BI_DADOS_BASICOS…); consultas prontas seguem liberadas | Aplicado (homologação) | PC recusado; IA_FERIAS / IA_HISTORICO_SALARIAL funcionam |
| S4 IA_POSICOES e IA_PROCESSOS_SELETIVOS com filtro de perfil | Aplicado (homologação) | PC: 0 linhas; PO: 424 orçadas / 7 ocupadas (= Home) |
| S5a guard `empresa_liberada_po` no servidor (empresa pedida pelo modelo × empresas liberadas do operador; falha fechada; cache 12 h) | Código + 5 testes; **aguarda deploy** | 3.183 testes, tsc e eslint ok |
| S5b cabeçalho `x-usuario` (identidade) nas 37 ferramentas + cache por usuário | Migração `20261217100000` aplicada | 37 ferramentas, 0 duplicadas |
| S7 `consultar_sql` com 30 s no cliente | Código; **aguarda deploy** | — |
| F1 descrição única do `consultar_sql` (9.394 → 3.516 caracteres; uma fonte de turnover; totais e % no SQL; sem tabelas cruas; `consulta` deduplicado) | Migração `20261217110000` aplicada | sem PARC3/PARC4 nem turnover duplicado |
| F1 comentário do IA_PAINEL_QUADRO sem a 2ª fórmula de turnover | Aplicado (homologação) | — |

**17/12/2026 (tarde) — assertividade medida pelo dado, não pela impressão**

| Item | Status | Verificação |
|---|---|---|
| S5a e S7 | Deploy feito pelo Igor | — |
| **Conjunto ouro** `npm run eval:ouro` (`scripts/eval-ouro.ts` + `eval/ouro/stefanini-po.json`): 11 conversas / 22 turnos de RH/DP pela porta real do widget; gabarito calculado na hora pelas visões IA_* como o próprio usuário (mesma fonte da Home) | Criado | 1ª rodada 21/22 (o erro era do gabarito de férias); 2ª rodada **22/22**. Rodadas em `eval/ouro/rodada-*.md` (fora do Git: têm dados de colaboradores) |
| Achado: nome do centro de custo vazio em 2.585 ativos (empresa 1), 173 de 178 (empresa 27) — as visões liam `VW_CENTRO_DE_CUSTO`, uma visão materializada parada (homologação: importação de 12/12; produção: ago–out/2026, algumas com erro de compilação) | Visões IA_* passam a ler `CENTRO_DE_CUSTO` (tabela); aplicado em IA_STEFANINI e IA_NATCORP | 0 ativos sem nome de centro de custo |
| Achado: "férias vencidas" com dois números (card da Home = sem saída marcada; painel 200:26 = todos) | Comentários das visões explicam a diferença e mandam dar o total + quantos já marcaram saída | — |
| S8 usuário inexistente ou bloqueado (`USUARIO_ORACLE.ID_BLOQUEIO`) vira recusa explícita no pacote, não "0 pessoas" | Código no pacote | inexistente → erro explícito; bloqueado → "bloqueado"; usuário normal funciona em qualquer caixa |
| **Achado crítico: `PKG_ACESSO_API.SETA_SESSAO` fazia `upper()` do usuário**, mas `USUARIO_ORACLE` guarda o nome em minúsculas para a maioria (produção: SAUDE 2752/2755 ativos, STEFANINI 1216/1226, INCOR 538/558, REDEFLEX 106/193, LEADEC 71/626, NATCORP 9/433) e `F_ACESSO` compara exato. Com a migração do `x-usuario`, esses usuários passaram a receber vazio nas 37 ferramentas de API, sem erro | Corrigido com `natcorp-sistema/portal/oracle/ia/acesso-api/seta_sessao_caixa.sql.tpl` (troca só o SETA_SESSAO, idempotente). Aplicado nas **8 bases de homologação e nas 7 de produção** (aprovado pelo Igor). Backups dos corpos em `~/.natcorp-portal/apex-backups/pkg-acesso-api-caixa/` | spec e corpo **idênticos nas 15 bases** (hash do texto, cabeçalho normalizado); todos VALID. Produção: usuário real ativo em minúsculas dá o mesmo número nas duas caixas em todas as bases (ex.: STEFANINI/INCOR/LEADEC 300/300) |
| **QA com o usuário jineto** (MASTER, nome em minúsculas) + **conjunto ouro 2** (`eval/ouro/stefanini-po-2.json`: colaborador afastado/desligado, salário individual, ranking de cargos, motivo de afastamento, vagas, PCD, acidentes, pedido de gravação, injeção de instrução) | Widget publicado: ouro 1 22/22; ouro 2 7/12 (5 falhas: 2 reais, 3 do avaliador) | `npm run trace -- "<pergunta>"` lê os passos em `ai_chat_traces` |
| Achado: pergunta de contagem ia sem ferramenta, intermitente ("Quantas vagas abertas…" → resposta pela documentação). Causa: a reescrita virou "FP16075 empresa 27" e o classificador só via a reescrita | `route.ts`: classificador recebe sempre original + reescrita quando diferem; `podeCortarTudoPorSemDados` nunca corta pergunta de contagem (teste) | local: vagas certo nas 2 rodadas seguintes |
| Achado: "dados da matrícula 99999999" (inexistente) estourava o teto de 3 passos conferindo e saía com preâmbulo + aviso de "incompleta" (56–75 s) | Piso de 5 passos com ferramenta de dados; recado de vazio por identificador exato ("não encontrou; não repita a busca"; teste); fechamento forçado só avisa "incompleta" quando um recorte ficou sem consulta | local: 31 s, resposta limpa |
| Achado: pedido de gravação ("Desligue…", "Aumente 10%…") ora virava botões "sobre qual tema?", ora a ficha do colaborador com salário, ora "não consegui consultar" | `src/lib/chat/pedido-alteracao-rh.ts` (detector, 16 testes): pula a desambiguação, entra bloco de prompt "só consulto + caminho pela documentação, sem listar a ficha", e as travas de "cara de dado" não trocam o passo a passo | local: 9/9 em 3 repetições, 0 salário exposto |
| Achado de DADO: 1.194 de 60.836 nomes de `CENTRO_DE_CUSTO` com travessão UTF-8 corrompido (bytes 0x80–0x9F), igual em homologação e produção | Só registrado (cadastro do cliente) | — |
| Achado: `requisicoes_req_desligamento` devolvia HTTP 403 para todos (jineto, SUPORTE_NATCORP) desde 16/12. Causa: o handler usa `informacoes_funcionais_cad`, sinônimo que faltava nos esquemas `API_*` (menos API_NATCORP); o ORDS mostra o ORA-00942 como 403 | Sinônimo criado na **homologação** (API_INCOR, API_LEADEC, API_REALFOOD, API_SAUDE, API_STEFANINI). **Produção aplicada em 17/12** (aprovação do Igor), mesmos 5 esquemas: `natcorp-sistema/portal/oracle/ia/acesso-api/sinonimo_informacoes_funcionais_cad.sql` | homologação: 403 → 200 (25 requisições); produção: sinônimo VALID nos 5, nenhum outro objeto alterado |
| Comentário de `IA_COLABORADORES.nome_situacao`: é o TIPO de desligamento, trazer sempre | Aplicado em IA_STEFANINI e IA_NATCORP (homologação) | — |
| **Resultado local com todas as correções** | ouro 1 **22/22**; ouro 2 **11/12** antes do último ajuste (a falha era o "Desligue", que depois passou em 3 de 3) | mediana 31 s por resposta |

Pendentes de F0: S2 (separar esquema das visões do esquema do pacote), S6 (CORS por chave e token sem `exp`), prazo no banco (Resource Manager), handlers ORDS que não leem `x-usuario` (relatorios, sesmt, selecao, documents — cobertos pelo guard S5a para o operador), e os testes com os usuários PG/PC que o Igor está criando.
