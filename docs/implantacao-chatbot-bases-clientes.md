# Implantação do chatbot de IA nas bases dos clientes (homologação e produção)

Levantamento de 14/12/2026, só leitura (portal `ehravstxcangsihjwshu`, base `vshoplhrhnjbvyfikxdb`,
exportações APEX do `natcorp-sistema`). Nada foi criado nem alterado.

## Pedido

- Chatbot implantado na base de **homologação e de produção** de cada cliente.
- **Ativo só em homologação**, exceto **natcorp**, ativo nas duas.
- **Uma conta de provedores de IA** para todos.
- Para cada cliente e ambiente, um **usuário técnico da IA com Client ID e Secret próprios**, no mesmo
  modelo das chaves do api-docs (client ORDS `client_credentials` criado por `<OWNER>.PRC_API_CRIAR_CLIENT`,
  Secret no Vault do portal, cadastro em `portal.api_chaves`).

## O que já está pronto

| Item | Estado |
|---|---|
| Provedores de IA | **Já é uma conta só**: 4 contas globais (`ai_providers.base_code=''`), 10 tarefas globais, nenhuma sobreposição por cliente. Nada a fazer. O custo continua separado por base (`ai_usage.base_code`). |
| Bases no chatbot | 14 linhas em `ai_bases` (7 clientes × produção e `-dev`), cada uma com credencial própria, 3 espaços de documentação e 1 chave de rastreio. |
| Ativação | Já está como o pedido: `-dev` ativas; produção inativa, exceto `natcorp`. **Exceção:** `realfood-dev` está ativa sem credencial (vai falhar em toda ferramenta). |
| Widget no APEX | Já embutido em produção natcorp nos apps 100, 200 e 300 (`c_site = https://www.natcorpbr.com.br/natcorp/ia`), bloco de `apex/token-rastreio.sql`. |
| Modelo de chaves | Portal: `PRC_API_CRIAR_CLIENT` em cada owner, `portal.api_bases` (host + caminho → conexão, owner, `<alias>_priv`, `<alias>_role`), Secret no Vault, `portal.api_chaves`. |

## O que está errado hoje

**As bases de homologação do chatbot usam o client de PRODUÇÃO.** Conferido pela impressão digital do
Client ID (nenhum segredo exibido):

| Base | URL das ferramentas | URL do token | Client |
|---|---|---|---|
| incor / incor-dev | `/apex/rh/incor` / `/apex/dev/incor` | `/apex/rh/incor/oauth/token` nas duas | o mesmo |
| leadec / leadec-dev | `/apex/natrh/leadec` / `/apex/dev/leadec` | `/apex/natrh/leadec/...` nas duas | o mesmo |
| natcorp / natcorp-dev | `/apex/rh/natcorp` / `/apex/dev/natcorp` | `/apex/rh/natcorp/...` nas duas | o mesmo |
| redeflex / redeflex-dev | `/apex/rh/redeflex` / `/apex/dev/redeflex` | `/apex/rh/redeflex/...` nas duas | o mesmo |
| saude / saude-dev | `/apex/hc/saude` / `/apex/dev/saude` | `/apex/hc/saude/...` nas duas | o mesmo |
| stefanini / stefanini-dev | `/apex/hcm/stefanini` / `/apex/dev/stefanini` | cada uma no seu ambiente | **diferentes (o único certo)** |
| realfood / realfood-dev | `/apex/rh/realfood` / `/apex/dev/realfood` | `/apex/rh/realfood/...` | **sem client nenhum** |

Na prática o chatbot de homologação pede o token à produção e chama a homologação com ele. Além disso,
os clients atuais não são "da IA": não há cadastro deles em `portal.api_chaves` (só existe 1 chave, da
Stefanini produção).

## Matriz de clients a criar

| Cliente | Homologação (conexão `sys-nathome`, `/apex/dev`) | Produção | Chatbot ativo |
|---|---|---|---|
| natcorp | `API_NATCORP` | **decidir**: `sys-oci-cloud` `/apex/rh` ou `sys-oci-app` `/apex/app` | homologação e produção |
| incor | `API_INCOR` | **decidir**: `/apex/rh` (cloud) ou `/apex/app` (app) | só homologação |
| redeflex | **falta cadastrar em `portal.api_bases`** (owner a confirmar) | **decidir**: `/apex/rh` ou `/apex/app` (`REDEFLEX`) | só homologação |
| leadec | `API_LEADEC` | `sys-oci-leadec` `/apex/natrh`, `API_LEADEC` | só homologação |
| saude | `API_SAUDE` | `sys-oci-hc` `/apex/hc`, `API_SAUDE` | só homologação |
| stefanini | `API_STEFANINI` | `sys-oci-stefanini` `/apex/hcm`, `API_STEFANINI` | só homologação |
| realfood | **falta cadastrar** (owner a confirmar) | **bloqueado**: `/apex/cloud/realfood` responde 503 e não tem owner ORDS | só homologação |

Total: 14 clients, ou 13 com a produção da RealFood fora até existir o owner.

O caminho de produção de natcorp, incor e redeflex é a decisão pendente em
`natcorp-sistema/docs/AJUSTES-PENDENTES.md`: `/apex/app/*` está cadastrado mas responde 404, e o chatbot
usa `/apex/rh/*`. **Criar o client na conexão errada produz uma chave que não funciona.**

## Etapas

1. **Decisões** (abaixo).
2. **Conferência só leitura por base** (rota `previa` do portal): procedure instalada no owner, `<alias>_priv` e
   `<alias>_role` existem, nome livre, e o **privilégio cobre os módulos que o chatbot chama** (`chatbot/*`,
   `consultas`, `relatorios`, `estrutura`, `financeiro`, `sesmt`, `frequencia`, `pagamento`). Sem isso o token
   sai, mas as ferramentas dão 401.
3. **Criação** (escrita no Oracle de cada base, inclusive produção; só com aprovação): `PRC_API_CRIAR_CLIENT`
   com o usuário técnico da IA → Secret no Vault do portal → linha em `portal.api_chaves` com origem nova `ia`
   (exige migration: hoje o check aceita `solicitacao`, `importada_api_docs`, `importada_oracle`).
4. **Entrega ao chatbot sem passar por mãos**: gravar `client_id`, `client_secret`, `token_url` do ambiente
   (`/apex/dev/<alias>/oauth/token` na homologação) e o `session_key` atual, cifrados com a chave do app, numa
   credencial nova por base (`<Cliente> Homologação IA`, `<Cliente> Produção IA`). Manter a antiga até o teste
   passar; depois desativá-la.
5. **Teste por base**: token na URL real + uma ferramenta de leitura (`npm run eval:tools` filtrado pela base).
6. **Ativação**: conferir `ai_bases.active` (já certo) e **desativar `realfood-dev`** até ter credencial.
7. **APEX**: colar o bloco do widget (`apex/token-rastreio.sql`) nos apps PC, PG e PO de cada workspace de
   **homologação** (e em produção só natcorp, onde já está), com a chave de rastreio da base, a chave pública do
   widget e o slug do espaço. Pelo deploy do portal (homologação).
8. **Revogar os clients antigos** que hoje servem as duas bases, depois que o novo estiver em uso.

## Decisões (14/12/2026)

1. Produção: `/apex/rh` para natcorp, incor e redeflex ("edenred" na resposta = redeflex); `/apex/cloud` realfood;
   `/apex/natrh` leadec; `/apex/hc` saude; `/apex/hcm` stefanini. Homologação de todos em `/apex/dev`.
2. Usuário técnico: **Assistente IA Natcorp** (client `Assistente IA Natcorp - <Empresa> <Ambiente>`; o nome muda por
   base porque o portal só aceita um nome ativo por conexão e a homologação inteira é uma conexão só).
3. Criação em lote por uma rota nova do portal, sem Secret passando por mãos: tela **Chaves da IA**
   (`natcorp-sistema/portal/CHAVES-IA.md`), entrega pelo `scripts/receber-credencial-portal.ts`.
4. Redeflex tem homologação em `/apex/dev` como os demais. RealFood não tem API: criar o owner `API_REALFOOD` em
   homologação e produção **tomando a Leadec como modelo**.

## Estado da construção

| Peça | Estado |
|---|---|
| Script do chatbot `receber-credencial-portal.ts` | pronto; `estado` e `modulos` testados; `gravar` testado em ensaio (rollback): troca a credencial, herda a `session_key`, recusa token de outro ambiente |
| Portal: `ChavesIa.java`, tela `chaves-ia`, rotas e governança | pronto; compila; JS sem erro de sintaxe; **portal ainda não reiniciado** |
| Migration do portal `20261214130000_api_chaves_ia.sql` | **aplicada em 14/12** (origem `ia`, coluna `ia_base_code`, eventos novos, 3 bases: redeflex e realfood em `/apex/dev`, realfood em `/apex/cloud`); 17 bases no portal |
| URL da produção RealFood no chatbot | **trocada em 14/12** para `/apex/cloud/realfood` (auditado; base segue desligada) |
| Owner `API_REALFOOD` (modelo Leadec) | **a planejar**: DDL + módulos ORDS + privilégio/papel + `PRC_API_CRIAR_CLIENT`, em nathome e cloud |
| Widget nos apps de homologação de cada cliente | a fazer depois das chaves |
| Revogar os clients antigos compartilhados | depois que as chaves novas estiverem em uso |

## Rodada de 14/12/2026 (tarde): o que muda para o chatbot entrar nos portais de todas as bases

### Achados
- **`/apex/rh` é a PDB_APP (conexão `sys-oci-app`), não a `sys-oci-cloud`.** Prova: atividade APEX das últimas 24 h na
  PDB_APP (INCOR 302: 18.894 acessos de 392 pessoas; NATCORP 200; REDEFLEX 307). O portal tinha `/apex/rh` → cloud
  (cópias antigas): **corrigido** em `portal.api_bases` (natcorp, incor, redeflex → `sys-oci-app`) e as linhas
  `/apex/app` (404) **desativadas**. Sem isso a tela Chaves da IA criaria as chaves de produção na base errada.
- **Widget já instalado na produção PDB_APP**: página 9999 de PC/PG/PO de NATCORP, INCOR e REDEFLEX, todos com o mesmo
  bloco (chave de rastreio COMPARTILHADA do painel, widget do Operador nos três painéis, `c_site` absoluto). Por isso
  INCOR e REDEFLEX produção já "têm" o chatbot, mas ele fica indisponível porque as bases `incor`/`redeflex` do chatbot
  estão desligadas (é o desejado).
- **Homologação caía na base de produção**: o `P_BASE` do APEX é o nome do owner nos dois ambientes; `bases_do_codigo`
  casa o código inteiro, então `INCOR` da homologação ia para a base `incor` (desligada), nunca para `incor-dev`.
- Os 3 widgets (Colaborador, Gestor, Operador) e os espaços são **compartilhados** por todas as bases; cada base tem a
  sua chave de rastreio, mas nenhuma está confirmada (todas ainda aceitam a chave compartilhada do painel).

### Feito
- `apex/token-rastreio.sql`: o token sai com `P_BASE || '-DEV'` quando o banco é a homologação
  (`sys_context('USERENV','CON_NAME') = 'PDBHOME'`). Um bloco só serve aos dois ambientes.
- `src/lib/integrations/params.ts`: `baseDoCliente()` tira o `-DEV` antes de mandar o `base` às APIs do cliente
  (9 ferramentas usam). Teste em `params.test.ts` (18/18).
- Portal: rotas de produção corrigidas (acima).

### Ordem para ligar cada base (o que depende de mãos)
1. **Publicar o chatbot** com a mudança de `params.ts` (DEPLOY.md). Sem isso, na homologação as 9 ferramentas com
   `p_base` mandam `INCOR-DEV` às APIs.
2. **Reiniciar o portal** e criar as chaves em **APIs (ORDS) › Chaves da IA** (homologação: 7; produção: natcorp,
   incor, redeflex em `sys-oci-app`, leadec, saude, stefanini; realfood depois do owner `API_REALFOOD`).
3. **Colar o bloco** (`apex/token-rastreio.sql`, versão nova) na página 9999 de PC_<CLIENTE>, PG_<CLIENTE> e
   PO_<CLIENTE> de cada workspace que ainda não tem, homologação e produção. Na PDB_APP, trocar pelo bloco novo é
   opcional (a produção não usa o `-DEV`).
4. Conferir `CON_NAME` da homologação = `PDBHOME` antes do passo 3 (vem do levantamento do assistente do portal).
5. Depois: chave de rastreio própria por base (fecha o acesso cruzado entre clientes) e widget certo por painel.

### Página 9999 aplicada (14/12/2026, aprovado pelo usuário)
A 9999 dos portais dos clientes já era cópia idêntica da 9999 dos apps 100/200/300 da Natcorp produção (PDB_APP).
Na região "Chatbot", o trecho `apex_json.stringify(v_c1.BASE)` virou
`apex_json.stringify(upper(v_c1.BASE) || case when sys_context('USERENV','CON_NAME') = 'PDBHOME' then '-DEV' end)`,
só onde a região era idêntica à da Natcorp, com backup em `SYSTEM.BKP_9999_CHATBOT_20261214` de cada base:
homologação 24 (8 clientes, inclusive C100), APP 9, HC 3, LEADEC 3, STEFANINI 3, CLOUD 12 = **54 regiões**, todas com
o mesmo conteúdo novo (PC `A281A1842C`, PG/PO `917C146B7F`). Fora: a cópia antiga de SAUDE na CLOUD e workspaces sem
chatbot (ABRIL, PREVCOM, VALEBRUM, DPC, INTERSEPT). Desfazer: `plug_source` de volta a partir do backup.
