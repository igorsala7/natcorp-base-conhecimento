# Plano de correções da NATI — QA stefanini-dev de 15/12/2026

**Origem:** `docs/qa/qa-nati-stefanini-dev-2026-12-15.md` (17 turnos: 24% certos, 24% parciais, 53% errados; 0 de 5 em linguagem natural).
**Evidência usada:**
- rastreios `ai_chat_traces` da `stefanini-dev` desde 20:18Z (`scripts/analisar-traces.ts`, 21 turnos);
- cadastro `ai_tools` por SELECT somente leitura (`.audit/sql.ts`);
- replay do juiz de cobertura (`.audit/cobertura-ordem-replay.ts`, novo).

**Divisão:** o lado Oracle/ORDS é do agente principal (sessão natcorp-landing-66). O código e a configuração do chatbot ficam aqui.
**Estado:** tudo está no working tree. Não há commit nem deploy, e nada foi gravado em banco. A 2ª rodada (problemas 4A/4B, 5C e 6B) foi aprovada pelo dono em 15/12, com a ressalva de não cadastrar ferramentas de aniversariantes.

## Critérios usados para comparar alternativas

| critério | pergunta |
|---|---|
| **Acerto** | o turno do QA passa a responder com o dado certo? |
| **Segurança** | alguém alcança dado fora do escopo do painel (PO/PG/PC)? |
| **Custo** | quanto acrescenta em latência e tokens por turno? |
| **Regressão** | o que pode quebrar em outros turnos e bases? |
| **Esforço** | quanto custa fazer e verificar? |

Notas: ++ ótimo · + bom · 0 neutro · − ruim.

---

## Problema 3 — `integracoes:cobertura` corta a ferramenta certa (vem antes do 2, porque o alimenta)

### Causa-raiz: confirmada e corrigida, mas diferente da hipótese
A hipótese era "o juiz descarta mesmo com escore 0,73–0,80". O juiz **não estava vendo** a ferramenta:
- `src/lib/integrations/tool-builder.ts:1455-1460` montava as candidatas na **ordem de montagem** do cardápio (`Object.keys(tools)`).
- `src/lib/integrations/cobertura-prompt.ts:64` (antes) cortava em **6** (`MAX_CANDIDATAS = 6`).

| turno | ferramenta certa | 1ª do ranking? | posição na lista | o juiz viu? |
|---|---|---|---|---|
| 2 (centros de custo) | `estrutura_centros_custo` | sim, 0,735 | 11ª de 12 | não |
| 8 (benefícios) | `consultar_beneficios` | sim, 0,799 | 7ª de 8 | não |

### Alternativas

| alternativa | acerto | segurança | custo | regressão | esforço |
|---|---|---|---|---|---|
| A. Ordenar pela nota do ranking e manter o corte em 6 | + | 0 | ++ | **−** | ++ |
| B. Ordenar pela nota e mostrar o cardápio inteiro (até 18) | ++ | 0 | + (cerca de 150 caracteres por candidata, modelo barato) | ++ | ++ |
| C. Não cortar quando a 1ª do ranking passa de um piso | + | 0 | ++ | − (o "atestados" do dia 21/08 tinha 0,686 com a ferramenta errada) | + |

**A foi medida e rejeitada.** As essenciais (`always_include`) não têm nota. Com a ordenação, `estrutura_filiais` e `estrutura_empresas` caíram para depois da 6ª posição. Resultado do replay: consertou 2 turnos e quebrou outros 2 (turno 1, filiais, e N1b).

**Recomendada e implementada: B.**
- `ordenarCandidatasPorRanking` e `MAX_CANDIDATAS = 18`, em `cobertura-prompt.ts`.
- O passo `integracoes:cobertura` agora grava `lidas`, as candidatas que o juiz leu. Antes, um "não cobre" não tinha como ser auditado.

### Medição (replay real, modelo `query_rewrite`)
- **stefanini-dev, QA, 14 turnos julgáveis:** o código novo acerta os 14. Os turnos 2 e 8 viram `cobre=true` e apontam a certa. A receita de bolo continua `false`.
- **Todas as bases desde 11/12, 24 turnos, comportamento antigo × novo:** o veredito mudou em **2** turnos, os 2 do QA, ambos para o certo. Nenhuma regressão.
- **Limitação:** o gabarito é pequeno. Antes do deploy, vale rodar o replay numa janela maior (`.audit/cobertura-ordem-replay.ts '%' <desde>`, com custo de 2 chamadas baratas por turno).

### Testes
- `src/lib/integrations/cobertura.test.ts`, 4 casos novos: turno 8 real, essenciais sem nota, ranking ausente e 12ª candidata presente.
- O caso antigo "no máximo 6" foi reescrito, porque ele **codificava o defeito**.

---

## Problema 2 — dados inventados (tabela sem ferramenta)

### Causa-raiz: confirmada
- **Turnos 2 e 8:** é o problema 3. As ferramentas foram cortadas (`tool-builder.ts:1469-1491`) e o texto de capacidades foi trocado. Nada disse ao modelo que, sem ferramenta, ele **não pode** apresentar dado. Ele respondeu com tabela.
- **Turno 10 (afastados):** a cobertura deu `true` e havia 10 ferramentas, mas o modelo respondeu no passo 0 sem `tool_call`. Nenhuma checagem de saída existia; a resposta ia para a tela token a token (`src/app/api/v1/chat/route.ts`, laço do `textStream`).

### Alternativas

| alternativa | acerto | segurança | custo | regressão | esforço |
|---|---|---|---|---|---|
| A. Só prompt ("não invente") | − (prompt já pedia; o CLAUDE.md registra que defeito nunca esteve no prompt) | 0 | ++ | ++ | ++ |
| B. `toolChoice: "required"` no passo 0 quando `precisaDados` | + | 0 | 0 | **−** (o classificador erra; "como faço X?" viraria chamada à força; o forçamento já foi medido em 5/10 e 7/10, ver `docs/forcar-uma-ferramenta.md`) | + |
| C. **Trava de saída no servidor:** reter o texto até haver chamada de ferramenta; se o turno acabar sem nenhuma e o texto tiver forma de dado, trocar por "não consegui consultar" | ++ | + | + (só segura a frase de abertura nos turnos que chamam ferramenta) | + (falso positivo vira recusa honesta, recuperável) | + |
| D. C + aviso no prompt quando a cobertura corta num pedido de dado | ++ | + | ++ | + | ++ |

**Recomendada e implementada: D.**
- `src/lib/chat/dados-sem-fonte.ts` (novo, puro):
  - `pareceDadoDoSistema` detecta tabela Markdown com 2 ou mais linhas, lista de 3 ou mais itens com número, ou contagem de pessoas/registros;
  - `avaliarRespostaSemFonte` decide se bloqueia;
  - `RESPOSTA_SEM_FONTE` é o texto que substitui a resposta.
- `route.ts`:
  - `vigiarSemFonte` liga quando `integ.precisaDados === true`, não há tabela da tela e não há contexto de tela;
  - `onStepFinish` marca `houveFerramenta`;
  - os tokens ficam retidos até a 1ª chamada;
  - quando a trava bloqueia, grava o passo `resposta_sem_fonte` no rastreio;
  - desliga com `NATI_TRAVA_SEM_FONTE=off`.
- `tool-builder.ts`:
  - `IntegrationBundle.precisaDados` passa a ser exposto;
  - quando a cobertura corta num pedido de dado, o prompt ganha a frase "NÃO apresente números, nomes, listas ou tabelas como se fossem dados do sistema".

### Riscos conhecidos (apontados pela revisão)
- **Falso positivo:** resposta de documentação com 3 ou mais itens numerados com dígitos, num turno que o classificador marcou `precisaDados`. **Como medir:** contar o passo `resposta_sem_fonte` em `ai_chat_traces` na 1ª semana. Se passar de cerca de 2% dos turnos `precisaDados`, estreitar o detector.
- **Sem streaming:** nos turnos que terminam sem ferramenta, a resposta aparece de uma vez no fim.
- **Brecha:** qualquer ferramenta chamada libera a trava, inclusive uma de gráfico. É o que se aceita nesta versão.
- **Continuação legítima:** "e quantos desses são de SP?", respondida só pelo histórico, pode ser bloqueada. O modelo costuma usar `consultar_registros`, mas é o 1º lugar a olhar se aparecer falso positivo.

### Testes
- `src/lib/chat/dados-sem-fonte.test.ts`, 12 casos, com os textos reais dos turnos 2 e 8, orientação, passo a passo e esclarecimento.
- **Eval que falta:** reteste dos turnos 2, 8 e 10 no widget (`stefanini-dev`). O esperado é a resposta certa, ou "não consegui consultar", nunca tabela.

---

## Problema 1 — empresa presa à identidade

### Causa-raiz: confirmada no cadastro e no código
- **Cadastro (SELECT em `ai_tools`):** as 12 ferramentas têm `empresa`/`cod_empresa` com `origem: "identidade"` e `matricula` com `origem: "pessoa"`, todas com `guard = escopo_pessoa` e `panel_scope {PO: todos, PG: equipe, PC: proprios}`.
- **`params.ts:72-95` (antes):** o tipo `pessoa` só sabia ser matrícula. A descrição era fixa ("Matrícula do COLABORADOR-ALVO…").
- **`params.ts:173-177` (antes):** o fallback ia para `identity[campoIdentidade]`.
- **Segurança:**
  - `guards.ts:344-370` (`escopoPessoa`) e `guards.ts:385-409` (`escopoPainel`) comparavam só `modelArgs.matricula`;
  - a equipe do gestor era um `Set` de matrículas (`guards.ts:61-89`).
  - Com a empresa virando escolha do modelo, um gestor alcançaria 27/47 porque 1/47 é da equipe dele.
- **Evidência no rastreio (20:38:58Z):** `consultar_ferias {matricula:["47"]}` saiu com empresa 1 e disparou `titular_divergente` (pessoa errada), com `cache:true`.

### Alternativas

| alternativa | acerto | segurança | custo | regressão | esforço |
|---|---|---|---|---|---|
| A. Empresa como `pessoa` (`campoIdentidade=cod_empresa`); guard confere o **par** resolvido | ++ | ++ (fail-closed) | ++ | + (o modelo passa a informar a empresa ao consultar outra pessoa) | + |
| B. Matrícula composta "27/47" num único campo | + | + | ++ | − (quebra loop, procedência e o cache) | − |
| C. Resolver a empresa no servidor pela matrícula (consulta prévia) | + | + | − (+1 chamada ORDS por consulta; matrícula repetida em empresas é ambígua) | 0 | − |

**Recomendada: A. Código implementado; cadastro em migration não aplicada.**

`params.ts`:
- `ehPessoaEmpresa` identifica o parâmetro de empresa do alvo;
- a descrição da empresa passa a ser própria, e a da matrícula avisa para informar também a empresa;
- `valorPessoa`: **matrícula de outra pessoa sem empresa lança erro**, em vez de herdar a empresa do usuário;
- `alvoDaConsulta` devolve o par resolvido exatamente como `resolveParams` faz.

`guards.ts`:
- `GuardContext.params`;
- `Equipe {matriculas, pares}`, porque o ORDS já manda `cod_empresa` em `colaboradores_resumo` (confirmado pelo agente principal);
- `naEquipe` confere o par. Sem empresa nos itens, aceita só a mesma empresa do gestor;
- `alvoDoGuard`: "o próprio" é o **par** inteiro.

Correções que vieram da revisão (subagente `feature-dev:code-reviewer`):
- matrícula `modelo` sem `campoIdentidade` passa a ser conferida pelo valor cru (fail-closed);
- token sem `cod_empresa` não trata "empresa escolhida + própria matrícula" como o próprio;
- `acao/route.ts` e `confirmacao-direta.ts` também passam `params` ao guard.

Outros:
- `tool-builder.ts` passa `params: paramsEscopo` aos dois `runGuard`;
- `tools.ts` traz o texto de ajuda do tipo "Pessoa (por painel)" atualizado.

**Migration (NÃO aplicada):**
- `supabase/migrations/20261215200000_empresa_alvo_pessoa.sql` (idempotente);
- reversão em `supabase/reverts/20261215200000_empresa_alvo_pessoa.revert.sql`;
- a expressão foi conferida por SELECT somente leitura (`consultar_ferias` e `historico_financeiro_meses` → `pessoa`);
- **ordem obrigatória:** publicar o código antes e aplicar a migration depois.

**Pendências conhecidas, de baixa severidade:**
- **`team_membership` continua só por matrícula.** Nenhuma das 12 usa esse guard.
- **Loop de várias matrículas usa uma empresa só.** Uma lista de matrículas de empresas diferentes não se expressa numa chamada. O modelo terá de chamar uma vez por empresa.
- **`excludeSelf` ainda lê a matrícula crua.** É preexistente, e o filtro dos resultados cobre.

### Testes
- `src/lib/integrations/pessoa-empresa.test.ts`, 18 casos:
  - schema;
  - resolução 27/47;
  - recusa de matrícula de outro sem empresa;
  - o próprio usuário;
  - cadastro antigo;
  - gestor 1/47 passa, 27/47 não, multiempresa passa;
  - PC com mesma matrícula e outra empresa é negado;
  - PO livre;
  - `escopo_painel` equipe e próprios;
  - os dois fechamentos da revisão.
- **Eval depois da migration:** caso colaborador B (27/47) no `stefanini-dev` como Operador. Como Gestor, uma matrícula de subordinado repetida em outra empresa deve dar recusa.

---

## Problema 4 — nome não vira código

### Causa-raiz: confirmada (ORDS + chatbot)
- **ORDS (agente principal):** `estrutura/v1/empresa` devolvia só `upper(nvl(nome_abrev, nome))`. A empresa 27 aparecia como "SCALA", e não havia filtro por nome. **Atendido na homologação das 8 bases:**
  - `empresa`: parâmetro `nome` e colunas `razao_social` e `nome_abreviado`;
  - `filial`: parâmetros `nome` e `cidade`, empresa opcional, colunas `cidade_filial`, `uf` e `nome_filial_completo`.
- **Chatbot:**
  - `estrutura_empresas` e `estrutura_filiais` têm `cache_ttl 43200` com `cache_scope empresa`, e o parâmetro `termo` entra no cache. Turno N1: `termo=Stefanini`, `cache:true`, lista curta;
  - o modelo **chutou** `p_empresa=26`, `p_empresa=5` (não existe) e `p_empresa=31` para a W3haus (é a 43; rastreio 20:38:16Z);
  - a procedência (`src/lib/chat/procedencia.ts:26`, `RX_PESSOA`) cobre matrícula, CPF e candidato, mas **não empresa nem filial**. Por isso o código inventado passou.

### Alternativas

| alternativa | acerto | segurança | custo | regressão | esforço |
|---|---|---|---|---|---|
| A. Estender a **procedência** a `empresa`/`filial`: o código precisa ter vindo de resultado, identidade ou texto do usuário | ++ (fecha o chute) | + | ++ | 0 (códigos pequenos casam fácil; a proteção é parcial, mas nunca pior que hoje) | ++ |
| B. Cadastrar `nome`/`cidade` em `estrutura_empresas`/`estrutura_filiais` (novos parâmetros do ORDS) e tirar o termo do cache | ++ | 0 | + | + | + |
| C. Ferramenta nova "resolver_empresa_filial" | + | 0 | − (mais uma no cardápio) | 0 | − |
| D. Resolver pela ontologia antes do modelo | + | 0 | − (+1 passo pré-modelo, e a latência já é o problema 6) | − | − |

**Recomendada: A + B. Implementadas na 2ª rodada (aprovação do dono em 15/12).**

**A. Procedência de empresa e filial.**
- Funções novas em `src/lib/chat/procedencia.ts`: `tipoDeCodigoEstrutura`, `temProcedenciaEstrutura`, `chavesDeEstruturaDosFatos` e `recusaSemProcedenciaEstrutura`.
- O critério é mais estreito que o da matrícula. Na matrícula, número com menos de 3 dígitos passa livre; aqui não. O código só vale se veio de uma destas fontes:
  - uma **coluna do mesmo tipo** (empresa ou filial) num resultado do turno;
  - um **número isolado** que a pessoa digitou (o 4 de "<matrícula A>" não conta);
  - a empresa da identidade;
  - os **fatos da conversa**, isto é, empresa ou filial já usada numa chamada que deu certo.
- `tool-builder.ts` aplica a checagem logo depois da procedência de matrícula. A recusa manda chamar `estrutura_empresas nome=…` ou `estrutura_filiais cidade=…` e, se vier mais de um resultado, perguntar.
- `route.ts` junta os fatos ao conjunto de procedência (`idsComEstrutura`).
- **Ajustes vindos da revisão da 2ª rodada:**
  - o texto digitado só vale como número **perto de "empresa"/"filial"** ("empresa 20", "filial nº 5", "filiais 1 e 4") ou como **resposta curta** ("20", "a 20"). Antes, qualquer dígito valia: "w3haus" fornecia o 3, e "15/12" e "top 10" também passavam;
  - a identidade vale só para empresa;
  - os códigos digitados nas últimas 8 mensagens do usuário entram como chaves (`chavesDigitadas`, em `route.ts`).
- Testes: `src/lib/chat/procedencia-estrutura.test.ts`, 19 casos. Inclui o 31 da W3haus e o 5 da Orbitall barrados, "empresa 1" digitada aceita, coluna de empresa × coluna de contagem, fatos, lista e mensagens anteriores.
- **Riscos que ficam** (a acompanhar pelo passo `procedencia_bloqueada` no rastreio):
  - código que só aparece no contexto de tela do widget (filtro de página) é bloqueado;
  - nomes de parâmetro fora do padrão (`empresa_origem`, `cod_empresa_alvo`) escapam da trava.

**B. Busca por nome e cidade.**
- `filtrarPorTermo` (`tool-cache.ts`):
  - lê também `razao_social`, `sigla` e `cidade`;
  - casa **todas as palavras**, em qualquer ordem e ignorando "e/de/da/S.A."; "Stefanini Data e Analytics" e "analytics data" acham a 27;
  - quando nada casa, devolve a lista e **avisa** em `_termo_sem_casamento`, em vez de devolvê-la em silêncio.
- `buscaNoServidor`: chamada com `nome` ou `cidade` **não passa pelo cache** de 12 h. O `termo` continua sendo filtro local sobre a lista em cache.
- `tool-builder.ts` repete o filtro de `nome`/`cidade` localmente, para a base cujo ORDS ainda não tenha o parâmetro (a produção está a caminho).
- Migration `supabase/migrations/20261215210000_estrutura_busca_nome_cidade.sql`, **não aplicada**, com reversão em `supabase/reverts/`:
  - acrescenta `nome` às duas ferramentas e `cidade` às filiais (origem `modelo`, opcionais, local `query`);
  - reescreve a descrição do `termo`;
  - depois de aplicar, rodar `npm run embed:tools`.
- **Revisão:**
  - o refino local depois da busca no servidor não avisa "lista completa" (`avisar: false`);
  - a liberação do cache e o filtro de `nome`/`cidade` valem **só** para ferramentas `estrutura_*`;
  - a migration também acrescenta à descrição das duas ferramentas uma frase sobre `nome`/`cidade`, com o marcador `[busca nome]`;
  - a reversão só desfaz o que a migration marcou. A ida e volta foi conferida em CTE somente leitura: params e descrição voltam **idênticos** nas duas ferramentas;
  - **não rodar `npm run seed:natcorp`** depois dela: `scripts/natcorp-tools.ts` já diverge do banco e regravaria os params.
- Testes: `src/lib/integrations/busca-estrutura.test.ts`, 7 casos.
- O ORDS de produção já tem `nome`/`cidade` (confirmado pelo agente principal em 15/12).

**Medição pendente:** `npm run eval:tools` com casos novos no gabarito (N1, N2, N3). Os casos são decisão do dono.

## Problema 5 — interpretação

### Causa-raiz: confirmada
- **Aniversariantes:**
  - não existe ferramenta de aniversariantes cadastrada em `ai_tools` (SELECT por `path_template ilike '%aniversari%'` volta vazio);
  - o modelo usou `informacoes_pessoais_funcionais_resumido` com `p_dt_admissao_ini/fim` (rastreio 20:38:16Z), ou seja, **admissão**;
  - o ORDS tem dois endpoints prontos: `consultas/v1/aniversariantes` = **nascimento** (`empresa`, `mes`) e `consultas/v1/aniversariantes_empresa` = **admissão** (devolve `anos`).
- **Quebras não pedidas sobre amostra:**
  - o resultado traz `total:354, completo:false, amostra_enviada:44`;
  - o modelo calcula "top cargos" sobre 44 linhas;
  - existem `agrupar`/`agregar_valores` sobre o dataset inteiro, mas nada o obriga a usá-los.

### Alternativas e recomendação

| alternativa | acerto | custo | regressão | esforço |
|---|---|---|---|---|
| A. Cadastrar as duas ferramentas de aniversariantes, com descrições que separam nascimento ("aniversariantes", "aniversário" sem qualificador) de admissão ("tempo de casa", "aniversário de empresa") | ++ | ++ | + | + |
| B. Só descrição/ontologia | + | ++ | + | ++ |
| C. Amostra: quando `completo:false`, anexar ao `tool_result` uma instrução de que quebras exigem `agrupar` sobre o `_dataset`, e uma trava de saída que detecta "top N" sem chamada de `agrupar` no turno | + | + | 0 | + |
| D. Regra "não acrescente quebras não pedidas" no prompt | 0 | ++ | 0 | ++ |

**Decisão do dono (15/12): NÃO cadastrar ferramentas de aniversariantes** (alternativa A descartada). Esse tipo de caso vai seguir a direção da seção "Proposta: consulta direta por dblink". Até lá, "aniversariantes" depende das ferramentas atuais, e o erro nascimento × admissão continua possível.

**C implementada** (trava de quebra sobre amostra):
- `src/lib/chat/quebra-amostra.ts`, puro:
  - `ehResultadoAmostra` lê a tag `_amostra` de `datasets.ts`;
  - `ehAgregadora` cobre `agrupar`, `agregar_valores`, `estatisticas`, `consultar_registros` e `classificar_faixa`;
  - `temQuebraContada` reconhece tabela com coluna de contagem, ou 3 ou mais itens "categoria — número";
  - `removerQuebraSobreAmostra` tira a quebra e o título dela, mantém o resto (inclusive o total) e explica em uma frase.
- `route.ts`:
  - `onStepFinish` registra a amostra pendente; uma agregadora no mesmo passo ou depois a resolve;
  - enquanto há amostra pendente, o texto fica retido;
  - quando remove algo, grava o passo `quebra_sobre_amostra`;
  - desliga com `NATI_TRAVA_QUEBRA_AMOSTRA=off`.
- Uma listagem de registros (nome e matrícula) **não** é tratada como quebra e fica no texto.
- Custo: nos turnos com amostra e sem agregadora, a resposta aparece inteira no fim, sem streaming.
- **Revisão:**
  - lista "rótulo — número" só conta como quebra se **todos** os itens tiverem unidade ("18 colaboradores", "%") ou se houver um título de quebra acima ("Top 5 cargos:"). Isso preserva "Maria — 269084";
  - a tabela só conta com até 3 colunas e cabeçalho de contagem (sem casar a palavra "no").
- Testes: `src/lib/chat/quebra-amostra.test.ts`, 14 casos, com os textos dos turnos 3 e 7 e as listagens que devem ficar.
- **Risco aceito, a medir:** os turnos com amostra e sem agregadora perdem o streaming. Se o p50 percebido piorar, reter só a partir do 1º `|` ou item de lista.

**Contagem no servidor, para ir à origem do problema.**
- O agente principal publicou `GET /chatbot/consultas/v1/headcount` (homologação e produção, 15 esquemas): mesmos parâmetros e mesma regra de acesso da lista de pessoas, mais `agrupar`. Medido: 4,3 s contra 9,3 s da lista.
- Ferramenta `consultar_quantidade_colaboradores` em migration **não aplicada**: `supabase/migrations/20261215220000_tool_quantidade_colaboradores.sql`, com reversão.
  - copia a credencial, o escopo por painel, as 8 bases, os 3 agentes e os 6 módulos da ferramenta de pessoas;
  - sem cache;
  - sem `p_nome` e `p_matricula`;
  - `agrupar` "só o que foi pedido";
  - acrescenta à descrição da lista de pessoas o encaminhamento de "quantos" para ela, com o marcador `[contagem]`.
  - Depois de aplicar: `npm run embed:tools` e `npm run embed:tools:base`.
- Ela também entra como agregadora na trava de amostra. `p_empresa`/`p_filial` dela passam pela procedência de estrutura.
- D (prompt) foi descartada: a nota da amostra já dizia "NUNCA conte pela amostra", e não bastou.

## Problema 6 — latência antes da 1ª ferramenta (lado chatbot)

### Medição nos rastreios (correção do QA)
- **"Cobertura até 15 s" é o carimbo acumulado, não a duração.** A duração real é a diferença entre `top_k` e `cobertura`: **0,8 a 2,9 s**.
- Linha do tempo típica, todos os passos **em série**:

| passo | duração | turnos |
|---|---|---|
| `query_rewrite` | até 6,0 s | turno 11 |
| `analise` | 0,9 a 3,3 s | — |
| `identidade` | 6,8 s no 1º turno da sessão, depois cerca de 0,05 s | turno 1 |
| `facetas`/`top_k` (embeddings) | até 2,5 s | turno 4 |
| `cobertura` | 0,8 a 2,9 s | — |
| `ontologia` | 1 a 3 s | — |
| `rag` | 0,6 a 3,2 s | — |
| 1º passo do modelo | 3 a 6 s | — |

### Alternativas

| alternativa | ganho estimado | regressão | esforço |
|---|---|---|---|
| A. Rodar `cobertura` em paralelo com `ontologia` e `rag` (não depende deles; só corta tools no fim) | 0,8–2,9 s | baixa | + |
| B. Disparar `identidade` (login ORDS) no início do turno, em paralelo com `query_rewrite`/`analise` | até 6,8 s no 1º turno | baixa | + |
| C. Limitar `query_rewrite` a 2 s (falha aberta; já é opcional) | até 4 s | média (reescrita é usada em continuação) | ++ |
| D. Cache de sessão de `meus_dados`/identidade | pequeno (já há cache) | — | — |

**B implementada; A não, por dependência real.**

**B. Login em paralelo com a análise** (`tool-builder.ts`, `loginCedo`):
- o login do ORDS agora é disparado **antes** de `analisarPedido` e esperado no mesmo ponto de antes, com o mesmo tratamento de falha (erro relançado; operador segue sem login; os outros painéis fecham);
- quando a análise encerra o turno sem dados, o login fica sem uso: é uma chamada ao ORDS a mais nesses turnos;
- não há teste unitário de ordem, porque `buildIntegrationTools` não tem arnês para isso. A prova é o rastreio: o passo `identidade` deve cair para perto de 0 ms depois de `integracoes:analise`.

**A. Cobertura em paralelo com ontologia e RAG: não implementada.**
- `route.ts:1247` decide `perguntaDeDado = Object.keys(integ.tools).length > 0`.
- O `ragLimit` (`route.ts:1248`) e uma dezena de decisões seguintes (`temIntegTools`, `turnoAgentico`, os portões) dependem disso, e é exatamente o que a cobertura muda quando corta.
- Paralelizar exige execução **especulativa**: disparar o RAG presumindo "não corta" e refazer nos cerca de 9% de turnos em que ela corta (3 de 35 na semana medida). Isso mexe na rota de 3 500 linhas, e é para uma rodada própria, com medição.
- Ganho esperado: p50 0,77 s, p95 2,9 s.

**Medição — linha de base, ANTES** (`npm run perf:latencia -- --dias 7`, 35 turnos, produção):

| | p50 | p95 |
|---|---|---|
| turno | 20,5 s | 42,2 s |
| `identidade` | 52 ms | 945 ms |
| `integracoes:analise` | 903 ms | 3,2 s |
| `integracoes:cobertura` | 767 ms | 2,9 s |
| `rag` | 3,1 s | 4,5 s |
| `ontologia` | 194 ms | 3,4 s |
| `modelo:fim` | 3,0 s | 6,2 s |

**DEPOIS:** só dá para medir com o código publicado, porque `perf:latencia` lê os rastreios de produção. Repetir o mesmo comando 7 dias depois do deploy. Ganho esperado: o p95 de `identidade` deve cair para perto de zero no tempo bloqueante, com até cerca de 0,9 s a menos no p95 do turno, e até cerca de 6,8 s no 1º turno de uma sessão.

**Tokens:** os turnos com amostra de 44 linhas custaram cerca de 60 mil tokens. Reduzir a amostra quando o resultado vem incompleto é a alavanca, a medir com `.audit/tool-result-compacto-ab.ts`. Não foi feito.

## Pedidos ao agente principal (Oracle/ORDS)

1. ~~`estrutura/v1/empresa` com `nome`, `razao_social` e `nome_abreviado`~~: **feito na homologação** (8 bases).
2. ~~`estrutura/v1/filial` com `nome`, `cidade`, `uf`, `nome_filial_completo` e empresa opcional~~: **feito na homologação**.
3. ~~`colaboradores_resumo` com `cod_empresa` por item~~: **já existia**. O guard novo usa esse campo.
4. ~~Produção dos itens 1 e 2~~: **feita** em 15/12 ("data analytics" acha a 27 e "campina grande" acha 17/1, 20/1 e 20/4, na STEFANINI de produção).
5. ~~Contagem agregada~~: **publicada por ele** (`chatbot/consultas/v1/headcount`, homologação e produção). A ferramenta está em migration (problema 5). Motivo original: para "quantos ativos na empresa/filial X", um endpoint de contagem (`count(*)` agrupável por empresa, filial, situação, cargo ou centro de custo) evitaria `inf_pessoais_funcionais_resumido` e o `pkg_acesso_api.acesso` linha a linha. Isso também resolveria o problema 5C na origem: a quebra por cargo viria do banco, não da amostra.
6. **Lentidão** de `inf_pessoais_funcionais_resumido` com `p_matricula` (timeout de 30 s com `p_situacao=T` para uma pessoa): o filtro por matrícula não reduz o custo. Em andamento com ele.

## O que fica para o dono decidir

1. **Aplicar as migrations**, sempre depois do deploy do código:
   - `20261215200000_empresa_alvo_pessoa.sql` (problema 1);
   - `20261215210000_estrutura_busca_nome_cidade.sql` (problema 4B). O ORDS de produção já tem os parâmetros;
   - `20261215220000_tool_quantidade_colaboradores.sql` (contagem no servidor).
   Depois delas: `npm run embed:tools` e `npm run embed:tools:base`.
2. **Manter as duas travas de saída ligadas em produção.** Elas vêm ligadas por padrão: `NATI_TRAVA_SEM_FONTE` e `NATI_TRAVA_QUEBRA_AMOSTRA`, com `=off` para desligar. Acompanhar os passos `resposta_sem_fonte` e `quebra_sobre_amostra` na 1ª semana.
3. **Casos novos no gabarito:** N1–N3, colaborador B 27/47 e "top cargos" sobre amostra.
4. **Cobertura especulativa em paralelo com o RAG** (problema 6A): vale uma rodada própria?
5. **A proposta de consulta direta por dblink** (seção abaixo).

## Como o chatbot é publicado em produção (resposta, nada foi publicado)

- **Não há pipeline de deploy.**
  - `.github/workflows/ci.yml` só roda lint, testes e os avisos de "superfície medida".
  - `.github/workflows/eval.yml` roda as avaliações.
  - Nenhum dos dois faz ssh, pm2 ou push de imagem.
- **É manual, no servidor, por Docker Compose** (`DEPLOY.md`, seção "Atualizar"): `git pull` e depois `docker compose up -d --build`, que reconstrói a imagem `natcorp-kb` e reinicia `web` e `worker`.
  - As migrations são aplicadas à parte, só as novas (`npm run migrate:apply:prod`, ou `docker compose run --rm worker …`).
  - Depois do deploy, o worker precisa estar de pé.
- **Endereço:** o nginx do servidor serve o app sob `/natcorp/ia` com `proxy_pass http://127.0.0.1:3008`, sem barra no fim (`DEPLOY.md`, "Servindo sob um caminho"). O `basePath` entra no build pela `.env`.
- **O que o repositório não diz:** qual é o servidor e quem roda o deploy. A memória do projeto confirma o processo manual ("precisa REDEPLOY", "o app roda em Docker, não serverless") e que os caches são em memória por processo, ou seja, zeram a cada deploy.

## Proposta (direção futura do dono): consulta direta por dblink

**A ideia:** em vez de um endpoint ORDS por pergunta, como seria o caso de aniversariantes, a IA consulta tabelas e visões do cliente por dblink. O acesso continua respeitado pelo esquema **RHNATCORP**, com sinônimos para as visões de segurança, e por `usuario.seta_user`, que fixa o usuário da sessão antes da consulta.

**O que isso exige, no mínimo:**
1. **Só leitura, garantida no banco e não no prompt:**
   - usuário de dblink só com `SELECT` em sinônimos do RHNATCORP;
   - sessão `READ ONLY` (`SET TRANSACTION READ ONLY`);
   - nenhum privilégio de `EXECUTE` além de `seta_user`.
   - O servidor do chatbot recusa qualquer coisa que não seja um único `SELECT`/`WITH`, com parser e não com regex: sem `;`, sem `FOR UPDATE`, sem chamada a função fora da lista.
2. **Lista de objetos permitidos (allowlist):**
   - só as visões de segurança, com as colunas descritas pelo dicionário (`apps-catalogo/objetos/`, ontologia);
   - o SQL gerado é validado contra a lista antes de sair;
   - CPF e salário em colunas marcadas, sujeitas à mesma máscara e ao mesmo escopo de painel de hoje.
3. **Escopo por usuário:**
   - `seta_user(usuario)` em toda conexão, antes de qualquer `SELECT`, com o usuário do **token** e nunca do modelo;
   - pool de conexões que garanta que a sessão não vaze para outro usuário: `seta_user` a cada empréstimo e limpeza na devolução;
   - para PG e PC, conferir que as visões de fato recortam por equipe e por "próprio". Hoje parte desse recorte é feita pelo chatbot (`escopo_pessoa`), e passaria a depender 100% do banco.
4. **Limites:**
   - teto de linhas (`FETCH FIRST n ROWS`, injetado pelo servidor, não pelo modelo);
   - `timeout` por consulta (no dblink e no cliente; o QA já viu 30 s numa visão);
   - teto de custo, com `EXPLAIN PLAN` ou recusa de consulta sem filtro em tabela grande;
   - limite de consultas por turno, como `MAX_CHAMADAS_INTEGRACAO`.
5. **Auditoria:** registrar cada SQL executado (texto, usuário, base, linhas, ms) em `ai_tool_runs` ou tabela própria, com o mesmo rastreio do turno. O dono precisa poder responder "quem viu o quê".
6. **Assertividade:** o modelo escrevendo SQL troca o erro "escolheu a ferramenta errada" pelo erro "escreveu o SQL errado" (junção, filtro de situação, data). Mitigações:
   - visões semânticas prontas, por exemplo `vw_ia_pessoas` com `dt_nasc` e `dt_admissao` com nomes inequívocos;
   - exemplos verificados por visão;
   - as mesmas travas de saída desta rodada (dado sem consulta, quebra sobre amostra);
   - um gabarito de SQL com o resultado conferido no banco.

**Riscos principais:**
- vazamento entre usuários por sessão reaproveitada;
- injeção de SQL, quando o modelo é induzido pelo texto do usuário;
- consulta pesada derrubando o banco do cliente;
- recorte de equipe que hoje mora no chatbot e não no banco;
- custo de tokens com dicionário de dados no prompt.

**Sugestão de piloto:**
- uma única visão de leitura, por exemplo pessoas com nascimento, admissão, empresa, filial, cargo e situação, na homologação de uma base;
- só Operador (PO);
- com allowlist, teto e auditoria desde o 1º dia;
- comparar com o gabarito antes de abrir para PG e PC.

## Como foi verificado

- `npx vitest run`: **272 arquivos, 3 105 testes, todos passando** (depois da 2ª rodada e das correções da revisão).
- `npx tsc --noEmit`: nenhum erro em `src/`. Os 3 erros que restam estão em `scripts/analisar-traces.ts` e `scripts/nati-c100-e-chaves-apex.ts`, do agente principal, e não foram tocados.
- `eslint` nos arquivos alterados: 0 erros, com 5 avisos preexistentes em testes antigos. O `eslint .` inteiro acusa erros só em `.next-verify/` (artefato de build).
- Replay do juiz de cobertura em 24 turnos reais (números acima).
- As expressões das três migrations foram conferidas por SELECT somente leitura. Na de estrutura, a ida e volta (migration + reversão) foi simulada em CTE e voltou idêntica.
- Revisão de segurança independente nas duas rodadas (subagente `feature-dev:code-reviewer`).
- `perf:latencia`: só a linha de base. O "depois" depende do deploy.

## Skills usadas e por quê

- **`superpowers:test-driven-development`** (carregada): cada correção começou por teste vermelho (cobertura, par empresa+matrícula, detector). O teste antigo "no máximo 6" foi reescrito porque codificava o defeito. Saiu-se **bem**: o replay mostrou que a 1ª versão (só ordenar) regredia, e os testes guiaram a 2ª.
- **Método de `superpowers:systematic-debugging`** (aplicado sem carregar, para poupar contexto): a causa do problema 3 era outra ("o juiz não via a certa", não "o juiz descarta"). Isso foi provado pelos passos `top_k` e pelo replay, antes de qualquer conserto.
- **Auditores `.claude/agents/`:** a metodologia do `tool-schema-auditor` (número medido antes de recomendar; SQL de cadastro entregue ao dono) foi aplicada aos problemas 1, 4 e 5. Os auditores de prompt, agente e RAG não foram invocados: nenhum problema desta rodada estava no prompt ou no RAG.
- **`claude-api`:** não usada. O provedor é configurável (Vercel AI SDK), e nada aqui dependia de API específica.
- **`engineering-skills:senior-qa`:** não carregada. O plano de testes está nas seções acima, por problema.
- **Revisão:** subagente `feature-dev:code-reviewer`, exigido pela definição de pronto para mudança de escopo/acesso.
