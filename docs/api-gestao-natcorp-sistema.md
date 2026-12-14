# API de gestão para o natcorp-sistema (plano e contrato)

> Criado em 14/12/2026. Status: **PLANO com decisões tomadas (seção 6)**; contrato revisado com a
> sessão do natcorp-sistema; aguardando OK para iniciar a Fase 1.
> Consumidor: o assistente de IA do Portal do Sistema (`natcorp-sistema/portal`, Java 17).
> Quem muda uma rota daqui atualiza este arquivo e avisa o natcorp-sistema: nenhum teste daqui
> pega a quebra do outro lado (mesma lição do api-docs, ver `api-docs/docs/base-de-conhecimento.md`).

## 1. Objetivo

Permitir que o portal do natcorp-sistema (e o agente de IA dele) **crie, configure, leia e remova**
chatbots, parâmetros e APIs (integrações) desta plataforma sem passar pela tela do admin, com a
mesma regra de permissão, a mesma validação e o mesmo rastro de auditoria que o admin tem hoje.

## 2. Princípio de desenho

A API **não reimplementa regra**. Hoje cada ação do admin (`saveWidgetKey`, `saveTool`,
`createBase`...) mistura três coisas: sessão (`requirePermission`), validação (Zod) e gravação.
O padrão que já funciona aqui é o de `src/lib/content/publish-core.ts`: um **núcleo sem sessão**
chamado pela Server Action (depois do `requirePermission`) e pela rota `/api/manage` (depois do
`authorize(req, escopo)`). Uma regra, dois portões. Sem isso, a API e o admin divergem no
primeiro ajuste.

## 3. O que é cada coisa no banco

| Termo do pedido | Entidade | Ação do admin hoje | Permissão RBAC |
|---|---|---|---|
| Chatbot | `widget_keys` (+ `widget_key_spaces`, `config` jsonb) | `widget/actions.ts`: `saveWidgetKey`, `regenerateWidgetKey`, `deleteWidgetKey` | `widget.manage` |
| Persona / prompt | `spaces.chat_prompt` | `updateSpaceChatPrompt` | `space.manage` |
| Parâmetros de IA | tabelas `*_settings`, IA por finalidade | `/admin/sistema`, `/admin/ia` | `ai.configure` |
| API (base) | `ai_bases` (+ `ai_base_credentials`, `ai_base_credential_secrets`) | `integracoes/actions.ts`: `createBase`, `updateBase`, `deleteBase`, `saveCredential`, `testarBase` | `integrations.manage` |
| API (endpoint/ferramenta) | `ai_tools` (+ `ai_base_tools`, módulos, acesso) | `integracoes/tool-actions.ts`: `saveTool`, `duplicateTool`, `deleteTool`, `setBaseTool` | `integrations.manage` |
| Agente | `ai_agents` (+ `ai_agent_tools`) | `integracoes/agent-actions.ts` | `integrations.manage` |
| Artigos | `nodes`/`articles` | já exposto em `/api/manage/v1` | `content.*` |

## 4. Contrato (rotas novas sob `/api/manage/v1`)

Auth igual ao que existe: `Authorization: Bearer sk_live_...`, escopo = chave RBAC. Sem CORS:
o portal chama do **servidor Java**, nunca do navegador. Toda resposta é JSON; erro = `{error}`
com 400/401/403/404/409/422.

Convenções comuns a todas as rotas de escrita:
- `?dry_run=1` valida e devolve o que **seria** gravado, sem gravar, em formato fixo:
  `{acao, recurso, antes, depois, campos_alterados[], efeitos[]}` (efeitos: "gera embedding",
  "entra no funil de ferramentas"...). O portal desenha o diff a partir disso.
- Cabeçalho `Idempotency-Key` em POST/PATCH: vale 24 h; repetir a chave devolve o mesmo status e
  corpo; reusar a chave com corpo diferente = 422 `idempotency_conflict`.
- Cabeçalho `X-Natcorp-Ator` (id ou e-mail do usuário do portal que clicou "Aplicar"): gravado no
  `audit_log` junto com `actor = api_key:<id>`. Sem ele, a escrita é recusada (400 `actor_missing`).
- DELETE **apaga de verdade** e exige `?confirm=<id do recurso>`; sem isso, 409 `dependencies` com
  o que seria removido (dependências incluídas). A confirmação humana ("digite SIM ou NÃO") é do
  portal: ele só envia o `confirm` depois que o usuário digitou SIM.
- Erros: `{error, code}` com código de máquina (`scope_missing`, `not_found`, `dependencies`,
  `invalid_base_url`, `host_not_allowed`, `actor_missing`, `idempotency_conflict`, `validation`).
- Listas (`/tools`, `/bases`, `/chatbots`, `/agents`): `?limit=` (máx. 200) e `?offset=`, resposta
  `{items, total, limit, offset}`; varredura por `range()`, nunca confiando no teto de 1.000 do PostgREST.
- Save de ferramenta gera embedding: se passar de 25 s, responde 202 `{id, job_id}` e
  `GET /jobs/{job_id}` diz quando terminou.

Formato de leitura que o portal precisa:
- `GET /chatbots` devolve a `public_key` (pk_) **inteira**: é pública por natureza e o portal monta
  o bloco da página 9999 do APEX com ela.
- `GET /bases` traz `base_code, base_url, active`, `credential {nome, auth_type, tem_segredo,
  token_url}` (sem valor de segredo) e `chave_rastreio {existe, confirmada_em}`.
- `GET /settings` sem grupo lista os grupos e campos aceitos (o portal não codifica a lista).

| Método e rota | Escopo | Faz |
|---|---|---|
| `GET /chatbots` | `widget.manage` | lista chaves (sem segredo; `public_key` só o prefixo) |
| `GET /chatbots/{id}` | `widget.manage` | detalhe: config, espaços, origens, rate limit |
| `POST /chatbots` | `widget.manage` | cria; body = o mesmo schema Zod do `saveWidgetKey` |
| `PATCH /chatbots/{id}` | `widget.manage` | altera config, espaços, origens, ativo |
| `POST /chatbots/{id}/regenerate` | `widget.manage` | nova `pk_` (devolvida uma vez) |
| `DELETE /chatbots/{id}` | `widget.manage` | remove (ver seção 6) |
| `GET/PATCH /spaces/{slug}/persona` | `space.manage` | lê e grava `chat_prompt` |
| `GET/PATCH /settings/{grupo}` | `ai.configure` | parâmetros por grupo (lista fechada de grupos e campos) |
| `GET /bases` · `GET /bases/{id}` | `integrations.manage` | bases com credencial mascarada |
| `POST /bases` · `PATCH /bases/{id}` · `DELETE /bases/{id}` | `integrations.manage` | CRUD da base |
| `PUT /bases/{id}/credential` | `integrations.manage` | grava segredo; **nunca devolve** |
| `GET /jobs/{id}` | qualquer escopo de escrita | estado de um save demorado (embedding) |
| `POST /bases/{id}/test` | `integrations.manage` | reusa `testarBase` |
| `GET /tools?base=` · `GET /tools/{id}` | `integrations.manage` | ferramentas com schema de parâmetros |
| `POST /tools` · `PATCH /tools/{id}` · `DELETE /tools/{id}` | `integrations.manage` | CRUD; o save dispara o embedding como hoje |
| `POST /tools/{id}/test` | `integrations.manage` | reusa `testar-tool-action` com entrada informada |
| `GET/POST/PATCH/DELETE /agents...` | `integrations.manage` | idem para agentes e vínculo agente↔ferramenta |

## 5. Passo a passo de implantação

Cada fase termina em algo que roda e se testa com `curl`. Não avançar com a anterior vermelha.

**Fase 1: núcleos sem sessão (refatoração, comportamento idêntico).**
Extrair `src/lib/widget/widget-core.ts`, `src/lib/integrations/base-core.ts`,
`tool-core.ts`, `agent-core.ts`. As Server Actions passam a ser `requirePermission` + núcleo.
Pronto quando: os testes existentes passam sem mudança e o admin faz o mesmo de antes.
*14/12: código escrito.* Núcleos: `src/lib/widget/widget-core.ts` (+ `public-key.ts`, puro),
`src/lib/integrations/{base-rules,base-core,tool-rules,tool-core,agent-core}.ts`. As Server
Actions viraram portão + núcleo. tsc e lint limpos; 2.961 testes passando (inclui 25 novos das
regras puras). Dois desvios intencionais: o cache de contexto é limpo também quando o desempate
(ferramenta) ou o vínculo de ferramentas (agente) falha depois da linha já gravada; e ids de
ferramenta repetidos num agente são deduplicados em vez de derrubar o save.
*Revisão independente (14/12):* sem regressão no admin. Corrigido: (a) o update de chatbot agora
confere o DONO da chave no banco e recusa se for de outra documentação (com o cliente de serviço
da API não há RLS para barrar); (b) `syncBaseSpaces` não descarta mais o erro. Regras para a
API herdadas da revisão: `spaceId` de regenerate/delete vem de `widgetKeyOwner`, nunca do corpo;
`baseId` do corpo nunca autoriza; delete+insert de vínculos (base↔documentação, tool↔base,
agente↔tool) não é atômico, então a API deve usar RPC transacional. 2.963 testes passando.
Falta: conferência manual no admin (salvar chatbot, base, credencial, ferramenta e agente).

**Fase 2: leitura.** Todas as rotas GET. Pronto quando: o portal lista chatbots, bases e
ferramentas reais com a chave de teste, e uma chave sem escopo recebe 403.
*14/12: pronta no código, NÃO implantada em produção.* Rotas: `GET /chatbots[?space=]`,
`/chatbots/{id}`, `/spaces/{slug}/persona`, `/bases`, `/bases/{id|base_code}`,
`/tools[?base=id|base_code]`, `/tools/{id}`, `/agents`, `/agents/{id}`. Consultas em
`src/lib/api/manage-queries.ts`; peças puras (paginação, resumo de credencial) em
`manage-read.ts`; `authorize` passou a devolver `{error, code}` (`unauthorized`,
`scope_missing`), campo novo e compatível. Provado contra o banco real com 2 chaves sk_
temporárias (apagadas): 18/18, incluindo 1.586/1.586 vínculos tool↔base (vínculos lidos com
`fetchAllPaged`) e nenhum valor de segredo nas respostas (25 conferidos decifrando o blob).
**`/settings` ficou para a Fase 3:** as tabelas de configuração misturam parâmetro e segredo
(SMTP, WhatsApp) e a lista fechada de campos precisa ser desenhada.
Achado de dado: a credencial Microsoft da `stefanini-dev` (inativa) tem client_secret igual ao
tenant, erro de cadastro a corrigir antes de ativá-la.

**Fase 3: chatbots e parâmetros.** POST/PATCH de chatbots, persona e settings, com `dry_run`,
`Idempotency-Key` e auditoria. Pronto quando: criar → ler → alterar → regenerar faz o
round-trip e aparece em `/admin/auditoria`.

*14/12: pronta no código, NÃO implantada em produção.* Rotas: `POST /chatbots`,
`PATCH /chatbots/{id}` (parcial; `config` mesclado; dona, tipo e id não mudam),
`POST /chatbots/{id}/regenerate`, `DELETE /chatbots/{id}?confirm={id}` (409 `dependencies`
com contagens antes), `PATCH /spaces/{slug}/persona` (`{persona}`; mesma regra do admin).
Todas exigem `X-Natcorp-Ator`, aceitam `?dry_run=1` (formato fixo) e `Idempotency-Key`
(tabela `api_idempotency`, migration `20261214130000`, RLS sem policy). Auditoria com
before/after completos e `after._api {chave_id, chave, ator}`; no DELETE ela é gravada ANTES
e, se falhar, nada é apagado (`audit_failed`). Peças em `src/lib/api/manage-write*.ts`.
Provado contra o banco real: 18/18 (chatbot de teste inativo, persona regravada com o mesmo
texto; chave e chatbot de teste apagados). `/settings` continua pendente: decisão do Igor
sobre quais parâmetros expor.
Achado: `src/lib/database.types.ts` está bem defasado do banco (regerar inteiro quebra 42
pontos de código); entrou só o bloco gerado da `api_idempotency`. Regerar é tarefa à parte.

**Fase 4: APIs (bases e ferramentas).** CRUD com as guardas da seção 6; credencial write-only
num escopo separado. Pronto quando: uma ferramenta criada pela API aparece em `/admin/integracoes`
com embedding gerado e passa no `POST /tools/{id}/test`.

*14/12, Fase 4a (ferramentas e agentes): pronta no código, NÃO implantada.* `POST /tools`
(`active` obrigatório e explícito), `PATCH /tools/{id}` (parcial; `bases`, `modulos` e
`vence_de` só são reescritos se vierem), `DELETE /tools/{id}?confirm=`; `POST /agents`,
`PATCH /agents/{id}` (sem `toolIds` no corpo, as ferramentas atuais são mantidas;
`requires_perfil` e `publico` preservados), `DELETE /agents/{id}?confirm=` (auditoria com
`tool_ids` antes de apagar). Provado: 14/14, incluindo PATCH vazio em dry_run nas 127 tools e
4 agentes sem nenhuma mudança. Esse teste achou dois defeitos do schema (PCAND descartado,
oauth2_user recusado), corrigidos em `7257762`. Decisão em aberto do Igor: `candidatos_externos`
está no agente de candidato mas sem PCAND (candidato não a usa); não dá para saber se perdeu o
campo num save antigo. **Fase 4b (bases, credencial, hosts internos, testes de API) pendente.**

**Fase 5: exclusão e trava de impacto.** DELETE com `confirm` e relatório de dependências.
**Medir** `npm run eval:tools` antes e depois de qualquer ativação de ferramenta feita pela API
(é superfície medida: catálogo novo muda o funil).

**Fase 6: contrato publicado.** OpenAPI em `docs/`, coleção para o `#/api` do portal e teste de
contrato que quebra a CI se uma rota mudar de forma.

**Lado natcorp-sistema (em paralelo, a partir da Fase 2):**
1. Chave `sk_` criada em `/admin/chaves-api` com os escopos mínimos; guardada no Vault do portal
   (`portal.segredos_sistema`), nunca no repositório.
2. Um cliente Java único (`GestaoKb.java` ou dentro de `ApiCliente`) que fala com `/api/manage/v1`.
3. Ferramentas do assistente em `IaFerramentas`: leitura livre; **escrita só com confirmação do
   usuário** (regra do portal: "você lê sozinho; quem grava é o usuário"), sempre via `dry_run`
   primeiro, mostrando o diff.
4. Governança: ação nova `acao:kb:escrita` ("Alteração na Base de Conhecimento") nas regras.
5. Coleção "Base de Conhecimento: gestão" no `#/api` para teste manual.

## 6. Decisões do Igor (14/12/2026)

1. **Ativa ou inativa ao nascer:** quem chama decide. `POST /tools` aceita `active` (booleano,
   obrigatório no corpo, sem padrão implícito); o `dry_run` mostra em `efeitos` se ela entra no funil.
2. **Credenciais pela API:** sim, no **mesmo escopo** `integrations.manage` (não há
   `integrations.secrets`). `PUT /bases/{id}/credential` grava e nunca devolve o valor. Do lado do
   portal, segredo continua fora da IA: só a tela grava (acordado com a sessão do natcorp-sistema).
3. **DELETE apaga de verdade**, sempre com confirmação: o usuário digita SIM ou NÃO no portal e
   só então o `?confirm=<id>` é enviado.
4. **Destinos internos com lista:** `base_url` em IP privado ou `localhost` só passa se o host
   estiver na allowlist `integracoes_hosts_internos` (mantida em `/admin/sistema`, permissão
   `ai.configure`, vazia por padrão, **sem rota na API**: se ficasse sob `integrations.manage`, a
   própria chave `sk_` poderia liberar o host que quer usar). Metadados de nuvem (169.254.169.254,
   metadata.google.internal) ficam bloqueados sempre, mesmo na lista. Fora da lista: 422
   `host_not_allowed`.

## 7. Riscos

- **Chave `sk_` com `integrations.manage` é poder de criar chamadas HTTP com credencial da
  empresa, e agora também de gravar credenciais** (decisão 2). Se vazar, quem a tem troca o
  segredo de uma base e redireciona chamadas. Mitigação: rotação, `last_used_at` monitorado,
  `X-Natcorp-Ator` obrigatório e alerta no `audit_log` para toda gravação de credencial.
- **Divergência admin × API** se a Fase 1 for pulada.
- **Catálogo de ferramentas** é o eixo FERRAMENTA da assertividade: criação em massa pela IA do
  portal sem medição degrada o chat. A Fase 5 existe por isso.
