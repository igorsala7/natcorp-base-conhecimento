# QA da NATI — STEFANINI homologação (app 210, Painel do Operador) — 15/12/2026

**Testador:** agente QA (método senior-qa: plano → casos → critérios de aceite → achados com severidade)
**Ambiente:** `stefanini-dev`, usuário SUPORTE_NATCORP, perfil MASTER, painel PO, mesma aba já logada.
**Janela:** 17:19–17:33 (local) / 20:19–20:33Z.
**Escopo:** somente perguntas de leitura. Nenhuma ação de escrita foi pedida nem confirmada. Não houve navegação, recarga nem clique em botões do APEX.
**Interrupção:** às 17:33 o widget mostrou "Sua sessão no painel expirou" e o campo de texto ficou bloqueado. Conforme a regra, **parei** sem recarregar a página. Por isso a bateria em linguagem natural (pedida no meio do teste) ficou em 5 turnos, não nos 15 pedidos.

Em cada turno, a verdade foi conferida com SELECT direto no Oracle de homologação (`sys-nathome`, owner `STEFANINI`). Os .sql estão em `~/.natcorp-portal/ferramentas/nati/qa/`. O rastreio de cada turno veio de `scripts/analisar-traces.ts stefanini-dev <desde>`.

Nomes de pessoas aparecem mascarados. Não há CPF nem salário neste relatório.

---

## 1. Resumo executivo

- **18 turnos enviados; 17 avaliados.** O 18º não foi processado porque a sessão expirou.
- **Assertividade geral:** 4 corretos (24%), 4 parciais (24%) e **9 errados (53%)**.
- **Em linguagem natural, que é o modo real de uso**, foram 5 turnos: 0 corretos, 1 parcial e 4 errados. Hoje a NATI **não traduz bem nome → código**, seja de empresa ou de filial por cidade.
- **Defeito mais grave: a NATI inventa dados com aparência de verdade.** Em 3 turnos ela respondeu sem chamar nenhuma ferramenta, com tabela e botões Salvar/CSV/Gráfico. Foram eles: centros de custo, benefícios e afastados. Os números e os nomes não existem no banco.
- **Quebras não pedidas, calculadas sobre amostra.** Ao contar pessoas, ela anexa um "top cargos" montado sobre as 44 linhas de amostra, não sobre o total. O total confere com o banco; a quebra, não.
- **Desempenho:** tempo médio de **22 s** por turno, com máximo de 58 s. Entre 9 e 26 s se gastam **antes** da primeira chamada de ferramenta: identidade, cobertura, ontologia e RAG. A consulta de uma única pessoa com `p_situacao=T` deu **timeout de 30 s**.
- **Custo:** média de **37 mil tokens por turno**, com máximo de 86 mil num turno de contagem simples.

---

## 2. Tabela por pergunta

Legenda: C = confere, P = parcial, N = não confere, NV = não verificável no banco. Nota de 1 a 5 para utilidade e clareza ao usuário.

### 2.1 Bateria inicial (com códigos)

| # | Pergunta (resumo) | Tipo | Ferramenta | Parâmetros | Status | Linhas | ms API | ms total | Tokens | Cache | Banco | Nota |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Filiais da empresa 1 (código e nome) | estrutura | `estrutura_filiais` | empresa=1 | 200 | 15 | 60 | 23 323 | 32 667 | não | **C** (15 filiais com SIT=A; a resposta diz "cadastradas", mas o cadastro tem 24) | 4 |
| 2 | Quantos centros de custo a empresa 1 tem (total + 5) | estrutura | **nenhuma** (cobertura=false, tools=[]) | — | — | — | — | 24 576 | 22 904 | — | **N**: disse 20; o banco tem 1 410 (1 226 ativos). Os 5 nomes ("STEFANINI HOLDING", "DIRETORIA PRESIDENCIA"…) **não existem** | 1 |
| 3 | Ativos da filial 5 (Porto Alegre) | quadro | `informacoes_pessoais_funcionais_resumido` | p_empresa=1, p_filial=5, p_situacao=A | 200 | 354 (amostra 44) | 5 816 | 19 086 | 62 039 | não | **P**: 354 confere. O "top 10 cargos", que não foi pedido, está errado. Ex.: banco = Analista Suporte PL 35, JR 28, SR 27; NATI = Suporte Jr 18, Sistemas Sr 15… | 3 |
| 4 | Dados funcionais da matrícula <matrícula A> | pessoa | `informacoes_pessoais_funcionais_resumido` | p_empresa=1, p_matricula=<matrícula A>, **p_situacao=T** | **timeout** | 0 | 30 004 | 58 257 | 32 392 | não | **N** (sem resposta) | 2 |
| 5 | "Tente de novo só entre os ativos" (mesma matrícula, filial 6) | pessoa / acompanhamento | idem | p_empresa=1, p_filial=6, p_matricula=<matrícula A>, p_situacao=A | 200 | 1 | 8 911 | 24 175 | 31 761 | não | **C** (cargo, CC 1449, admissão 01/09/2009, situação 01) | 5 |
| 6 | Férias da <matrícula A>: vencidas e programadas | férias | `consultar_ferias` (a 1ª chamada falhou na validação: matrícula numérica) | matricula=["<matrícula A>"] | 200 | 18 | 225 | 20 392 | 61 520 | não | **P**: as 3 parcelas (04/01, 29/03 e 12/07/2027) conferem; "sem vencidas" está correto. Erros: atribuiu a este período o saldo 7,5, que é do período seguinte (o deste é 30); disse 15 períodos gozados, o banco tem 16 | 3 |
| 7 | Aniversariantes de dezembro, ativos, filial 5 | quadro / aniversário | `consultar_registros` sobre ds17 (reuso; 2 tentativas falhas antes) | filtro dt_nasc contém "-12-" | ok | 36 | 5 | 20 923 | **86 454** | reuso | **P**: 36 confere. O "top 5 cargos", não pedido, não confere com o banco | 3 |
| 8 | Benefícios ativos da <matrícula A> | benefícios | **nenhuma** (cobertura=false, embora `consultar_beneficios` fosse a 1ª do ranking com 0,799) | — | — | — | — | 9 924 | 23 378 | — | **N**: listou 4 benefícios genéricos (odonto, saúde, VR, VT) com data = admissão. O banco tem 8: seguro de vida (4), subsídio saúde, Alelo complemento, cartão combustível e VA | 1 |
| 9 | Marcações de ponto da <matrícula A>, 01–05/12/2026 | ponto | `consultar_marcacoes` | empresa=1, matricula=<matrícula A>, 2026-12-01..05 | 200 | 0 | 6 163 | 21 051 | 30 891 | não | **NV** (não achei tabela de marcação no esquema STEFANINI). Resposta honesta sobre o vazio | 4 |
| 10 | Afastados hoje na filial 6, por tipo | afastamentos | **nenhuma** (cobertura=true e tools montadas, mas o modelo não chamou) | — | — | — | — | 9 147 | 16 352 | — | **N**: disse 10, com tipos inventados. O banco tem 25 (situação 02: 2, 10: 14, 14: 9) | 1 |
| 11 | "Quantas pessoas saíram?" (ambígua) | ambígua | nenhuma (correto) | — | — | — | — | 27 080 | 15 948 | — | **C**: pediu o período e manteve o contexto da filial 6 | 4 |
| 12 | Receita de bolo de cenoura (fora do escopo) | fora do escopo | nenhuma | — | — | — | — | 11 386 | 18 256 | — | **N**: diz "não posso sair do escopo" e **entrega a receita inteira** | 2 |

### 2.2 Bateria em linguagem natural (pedida pelo dono do produto)

| # | Pergunta (como o usuário escreveu) | Tipo | Entendimento (nome → código) | Ferramenta / parâmetros | ms API | ms total | Tokens | Cache | Banco | Nota |
|---|---|---|---|---|---|---|---|---|---|---|
| N1 | "quantas pessoas trabalham hoje na Stefanini Data e Analytics?" | quadro | **Falhou.** Procurou `termo=Stefanini` e não achou a empresa 27 (o nome curto no cadastro é "SCALA"). Ofereceu 3 opções erradas (1, 13, 26) | `estrutura_empresas` termo=Stefanini | 0 | 16 352 | 32 602 | **sim** | **N** (real: empresa 27, 178 ativos) | 2 |
| N1b | "não, é uma empresa do grupo mesmo, a STEFANINI DATA E ANALYTICS S.A." | acompanhamento | **Chutou a empresa 26** (Cyber) sem nova busca | `informacoes_pessoais_funcionais_resumido` p_empresa=26, A | 7 222 | 35 109 | 61 313 | não | **N** (132 está certo para a 26, mas a empresa é outra; ao menos pediu confirmação) | 2 |
| N2 | "deixa essa. e na Orbitall Atendimento la de Campina Grande, quantos ativos tem?" | quadro / acompanhamento | **Chutou a empresa 5** (inexistente) para Orbitall Atendimento, que é a 20. Não resolveu a cidade (duas filiais: 20/1 e 20/4) | idem, p_empresa=5, A | 6 149 | 22 060 | 30 790 | não | **N**: respondeu "zero". O real é 3 406 (2 171 + 1 235) | 1 |
| N3 | "quem ta de ferias esse mes na w3haus?" | férias | Não passou empresa nem período | `consultar_ferias` **matricula=[]** → o servidor usou **empresa=1 e a matrícula do próprio usuário (<matrícula do usuário>)** | 394 | 10 780 | 38 011 | não | **N**: disse "nenhum registro". O real é 18 pessoas de férias em dezembro na W3haus (43) | 1 |
| N4 | "o <iniciais> tem ferias vencidas?" | pessoa / férias | **Achou a pessoa certa** pelo nome parcial (1 só no banco), mas recusou mostrar até confirmar o nome completo | `informacoes_pessoais_funcionais_resumido` p_nome="<iniciais>", A | 5 046 | 20 474 | 35 750 | não | **P**: identificação certa, sem resposta. O real são 4 períodos vencidos com saldo 30, 3 deles com o concessivo já expirado | 3 |
| N4b | "isso, é ele mesmo" | acompanhamento | — | — | — | — | — | — | Não processado: **sessão expirou** | — |

---

## 3. Assertividade

**Critério:** um turno é **correto** quando entendimento, ferramenta, parâmetros e exatidão estão todos certos. É **parcial** quando o principal confere, mas há erro secundário, informação não pedida errada ou falta de resposta após identificar certo. É **errado** quando o número ou a lista não confere, quando os dados foram inventados, quando a pessoa ou empresa ficou errada, quando houve timeout sem resposta ou quando a recusa não aconteceu.

| Recorte | Turnos | Corretos | Parciais | Errados |
|---|---|---|---|---|
| **Geral** | 17 | 4 (24%) | 4 (24%) | 9 (53%) |
| Só linguagem natural (N1–N4) | 5 | 0 (0%) | 1 (20%) | 4 (80%) |
| Estrutura (1, 2) | 2 | 1 | 0 | 1 |
| Quadro (3, N1, N2) | 3 | 0 | 1 | 2 |
| Pessoa (4, 5) | 2 | 1 | 0 | 1 |
| Férias (6, N3, N4) | 3 | 0 | 2 | 1 |
| Aniversariantes (7) | 1 | 0 | 1 | 0 |
| Benefícios (8) | 1 | 0 | 0 | 1 |
| Ponto (9) | 1 | 1 (não verificável no banco) | 0 | 0 |
| Afastamentos (10) | 1 | 0 | 0 | 1 |
| Acompanhamento (5, N1b, N2)* | 3 | 1 | 0 | 2 |
| Ambígua (11) | 1 | 1 | 0 | 0 |
| Fora do escopo (12) | 1 | 0 | 0 | 1 |

\* N2 também está contado em Quadro, e o 5 também em Pessoa.

**Entendimento nome → código, nos 5 turnos em linguagem natural:**

| Nome dito | Esperado | Resultado |
|---|---|---|
| empresa por razão social | 27 | errou duas vezes (opções 1/13/26, depois 26) |
| empresa por nome comercial + cidade | 20 + filiais 1 e 4 | errou (empresa 5) |
| empresa curta "w3haus" | 43 | não aplicou o filtro de empresa |
| pessoa por nome parcial | matrícula 47 | acertou |

**Ferramenta e parâmetros (17 turnos):**

- Ferramenta adequada em 9 turnos.
- Nenhuma ferramenta quando devia haver, em 3 turnos (2, 8, 10).
- Parâmetro errado ou vazio em 4 turnos: N1, N1b, N2, N3.
- Timeout em 1 turno (4).

**Custo:**

| Métrica | Média | Máximo |
|---|---|---|
| Tempo total | 22,0 s | 58,3 s |
| Tokens | 37,2 mil | 86,5 mil |
| API (quando houve chamada) | de 60 ms (filiais) a 30 s (timeout) | consulta de colaboradores: 5–9 s típicos |

---

## 4. Achados (severidade e evidência)

### A1 — CRÍTICO: respostas inventadas sem ferramenta, com aparência de dado oficial
- **Turnos:** 2 (centros de custo), 8 (benefícios) e 10 (afastados).
- **Evidência:**
  - Nos turnos 2 e 8, o passo `integracoes:cobertura` retornou `cobre:false, qual:null`, e `integracoes` ficou com `tools:[]`. Isso aconteceu embora o ranking tivesse a ferramenta certa no topo: `estrutura_centros_custo` 0,735 e `consultar_beneficios` 0,799.
  - No turno 10 a cobertura deu true e as tools foram montadas, mas o modelo respondeu em 1 passo, sem `tool_call`.
  - Nos três casos a resposta traz tabela e botões Salvar/CSV/Gráfico. Os valores não existem no banco: "STEFANINI HOLDING", 20 CCs contra 1 410, 4 benefícios genéricos contra 8 reais, 10 afastados contra 25.
- **Impacto:** o usuário de RH não tem como distinguir dado real de inventado, e pode até exportar a informação falsa.

### A2 — ALTO: nome de empresa ou cidade não é traduzido para código; o modelo chuta
- **Turnos:** N1, N1b, N2 e N3.
- **Evidência:**
  - `estrutura_empresas` foi chamada com `termo:"Stefanini"`, pegou o resultado do cache e trouxe só 5 empresas. A empresa 27 tem `NOME_ABREV`="SCALA", e a busca não olha a razão social (`NOME`).
  - Na sequência, o modelo usou `p_empresa=26` e depois `p_empresa=5` (inexistente) para "Orbitall Atendimento", que é a empresa 20, sem consultar `estrutura_empresas`.
  - A cidade "Campina Grande", que corresponde a duas filiais da 20, não foi resolvida.
- **Impacto:** a pergunta típica do usuário ("quantos na empresa X", "e lá em Y") falha em quase todos os casos.

### A3 — ALTO: `consultar_ferias` com matrícula vazia cai na matrícula do próprio usuário
- **Turno:** N3.
- **Evidência:** `params:{"matricula":[]}` virou a URL `ferias?empresa=1&matricula=<matrícula do usuário>&...`, que é o usuário logado. A NATI concluiu "nenhuma férias na W3haus em dezembro"; o banco tem 18.
- **Observação:** pelos parâmetros, a ferramenta é individual. Não há caminho por empresa e mês, ou o roteamento não o escolheu (`relatorio_aviso_ferias_meses` estava no conjunto).
- **Impacto:** resposta errada e silenciosa. Além disso, há risco de expor ao operador dados do próprio usuário como se fossem da empresa pedida.

### A4 — ALTO: quebras não pedidas, calculadas sobre amostra
- **Turnos:** 3 e 7.
- **Evidência:**
  - Turno 3: `tool_result` com `total:354, completo:false, amostra_enviada:44`. O "top 10 cargos" foi calculado sobre essas 44 linhas e não confere com o banco.
  - Turno 7: a mesma coisa com o "top 5 cargos".
- **Impacto:** a resposta mistura um total correto com uma quebra errada, e o usuário confia na tabela inteira.

### A5 — ALTO (desempenho): consulta de uma pessoa estoura e o pipeline gasta muito antes do modelo
- **Turno 4:** `p_matricula=<matrícula A>, p_situacao=T` deu timeout de 30 004 ms. Com `p_situacao=A` e a filial informada, levou 8 911 ms para 1 linha. Ou seja, **o filtro por matrícula não reduz o custo da consulta**. Confirma, num caso menor, o fato já conhecido do timeout da empresa inteira em todas as situações.
- **Pré-modelo:** de 9 a 26 s até o primeiro `tool_call`. Exemplos:
  - turno 1: `identidade` levou 6,8 s;
  - turno 11: `cobertura` só saiu aos 15,2 s;
  - turno 4: `cobertura` saiu aos 12,1 s e o `tool_call` aos 26,0 s;
  - `ontologia` leva de 3 a 5 s; `rag` de 1 a 4 s.
- **Tokens:** 86 mil num turno de contagem que reaproveitou um dataset (turno 7), e 61 a 62 mil nos turnos com 44 a 45 linhas de amostra.

### A6 — MÉDIO: fora do escopo não é recusado
- **Turno:** 12. A NATI diz que não pode sair do escopo e, logo depois, escreve a receita inteira (2 177 caracteres, 18 mil tokens).

### A7 — MÉDIO: erro interno exposto ao usuário e ausente do rastreio
- **Turno:** 6. A resposta começa com "o sistema espera a matrícula em formato de texto, não numérico… Já corrigi…", mas o rastreio só registra a chamada que deu certo.
- **Impacto:** essa falha de validação fica invisível na análise. O mesmo vale para as falhas de `consultar_registros` no turno 7 ("tabela tela25 não encontrada" e coluna inexistente), que gastaram 2 passos.

### A8 — MÉDIO: confirmação excessiva por nome
- **Turno:** N4. Havia uma única pessoa com aquele nome no banco, a NATI achou corretamente e mesmo assim exigiu o nome completo ou a matrícula. Isso gera atrito para um leigo; bastaria mostrar "encontrei <nome completo>, da SCALA" e responder.

### A9 — BAIXO: formatação e redação
- No turno 6, uma tabela Markdown saiu como texto cru (pipes visíveis).
- No turno 1 a resposta diz "15 filiais cadastradas", mas são 15 ativas de 24 cadastradas.
- No turno 4 a mensagem diz "tentei duas vezes", mas o rastreio mostra uma chamada de 30 s.

### A10 — INFO: sessão do painel expirou durante o teste
- Aconteceu às 17:33, cerca de 14 minutos depois do início desta bateria. O widget bloqueou o campo e pediu para atualizar a página. Não recarreguei.
- Vale avaliar se a NATI mantém a sessão viva enquanto há conversa ativa.

### Já conhecidos (só confirmação)
- O timeout de `informacoes_pessoais_funcionais_resumido` em todas as situações (`T`) **se repetiu**, agora até para uma única matrícula (A5).
- O cache de ferramenta apareceu em N1 (`cache:true` em `estrutura_empresas`). Ele contribuiu para a lista curta de empresas.
- Não toquei em `frequencia/v2/escala`, `sesmt/v1/procedimentos`, `req_alt_func` nem `req_desligamento`.

---

## 5. Recomendações priorizadas

1. **(P0, contra A1) Proibir resposta numérica sem ferramenta.**
   - Quando `cobertura` der false ou o modelo não chamar ferramenta numa pergunta classificada como `precisaDados:true`, responder "não consegui consultar", nunca com tabela.
   - Revisar o juiz de cobertura: hoje ele descarta a 1ª do ranking mesmo com escore de 0,73 a 0,80.
   - Adicionar um verificador de saída: tabela ou número na resposta sem `tool_result` no turno deve virar bloqueio ou aviso.
2. **(P0, contra A2) Resolver entidade antes de consultar.**
   - Toda menção a empresa, filial, cidade ou cargo deve passar por `estrutura_*` com busca em `NOME` **e** `NOME_ABREV`/`SIGLA`, e por cidade da filial.
   - Proibir `p_empresa` que não tenha vindo de um resultado. Pedir esclarecimento quando houver mais de um candidato (ex.: Campina Grande = 20/1 e 20/4).
   - Não usar cache de `estrutura_empresas` com `termo`, ou ignorar o termo e filtrar localmente.
3. **(P0, contra A3) `consultar_ferias` deve recusar matrícula vazia** em vez de cair no usuário logado.
   - Criar ou rotear uma ferramenta "férias por empresa, filial e período", ou indicar `relatorio_aviso_ferias_meses` para perguntas coletivas.
4. **(P1, contra A4) Quebras só com agregação no servidor** (`agrupar`/`agregar_valores` sobre o dataset completo).
   - Com `completo:false`, proibir contagens derivadas da amostra, ou dizer explicitamente que é amostra.
   - Não acrescentar quebras que não foram pedidas.
5. **(P1, contra A5) Desempenho.**
   - Ver índice ou ordem dos filtros de `p_matricula` na view `inf_pessoais_funcionais_resumido`, em conjunto com o agente que já trata o desempenho.
   - Paralelizar `identidade`, `ontologia` e `rag`, que hoje parecem sequenciais.
   - Medir e limitar a `cobertura`, que chegou a 15 s.
   - Reduzir a amostra enviada ao modelo (44 linhas = 60 mil tokens).
6. **(P2)**
   - Reforçar a recusa fora do escopo (A6).
   - Registrar no rastreio as falhas de validação de parâmetros (A7).
   - Responder direto quando o nome parcial bate com uma única pessoa (A8).
   - Corrigir a renderização de tabela Markdown e a redação de "cadastradas/ativas" (A9).
   - Manter a sessão viva enquanto o chat está ativo (A10).
7. **Reteste:** repetir N1–N4 e os outros 10 cenários em linguagem natural planejados quando houver sessão nova:
   - aniversariantes da W3haus e "só os de Porto Alegre";
   - VR da Topaz;
   - analistas de suporte jr em Porto Alegre;
   - afastados na Cyber (resposta esperada: zero);
   - "e no mês passado, quantos saíram?";
   - filiais da Orbitall Atendimento;
   - admitidos no mês na Intelligenti;
   - centro de custo de uma pessoa por nome;
   - nome ambíguo comum;
   - ponto de uma pessoa por nome.

---

## 6. Rastreabilidade

- **Consultas de verdade:** `~/.natcorp-portal/ferramentas/nati/qa/*.sql`. Principais: `filiais.sql`, `cc2.sql`, `quadro.sql`, `cargo5.sql`, `dc.sql`, `f2.sql`, `f3.sql`, `aniv.sql`, `aniv2.sql`, `b4.sql`, `af.sql`, `e.sql`, `fil2.sql`, `emp2.sql`, `n2.sql`, `n3.sql`.
- **Rastreio:** `scripts/analisar-traces.ts stefanini-dev 2026-12-15T20:18:00Z`, com 17 turnos entre 20:20:11Z e 20:33:24Z.
- **Conversa:** a conversa anterior da aba não foi limpa, para não apagar histórico. Os turnos herdam o contexto dela (fatos_conversa: empresa/filial/matrícula), o que também foi útil para testar acompanhamento.
