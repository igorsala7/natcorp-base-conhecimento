# QA da NATI — stefanini-dev, 16/12/2026 (depois da 2ª rodada de correções)

**Papel:** operador de RH (painel PO, usuário de teste da homologação), perguntas estratégicas e sobre colaboradores específicos.
**Método:** gabarito tirado do banco de homologação ANTES de perguntar; cada turno conferido contra o gabarito e contra o rastreio (`scripts/analisar-traces.ts`). Conversa nova ("Limpar a tela", histórico mantido).
**Fora desta rodada:** painel do Gestor (PG). Precisa de login com um usuário gestor; o agente não faz login.
**Pessoas:** identificadas só por rótulo (A = 1/<matrícula A>, B = 27/<matrícula B>, U = o próprio usuário logado).

## 1. Resultado

| # | Pergunta (resumo) | Esperado (banco) | NATI | Nota |
|---|---|---|---|---|
| 1 | Quantas pessoas trabalham na Stefanini Data e Analytics | 178 (176 ativos + 2 afastados) | 178, chamados de "ativos" | **C** (rótulo impreciso) |
| 2 | 5 cargos com mais gente lá | 15 / 12 / 9 / 7 / 7 | idêntico, contagem no servidor | **C** |
| 3 | Quantos em Campina Grande | 3 430 (17/1, 20/1, 20/4) | "não há filiais da empresa 27 em Campina Grande" | **N** |
| 3b | Idem, "considerando todas as empresas" | 3 430 | "nenhum colaborador" | **N** |
| 4 | O B tem férias vencidas? (nome parcial) | 1 pessoa | achou, mas exigiu confirmação | **P** (atrito) |
| 4b | "sim, é ele" | 4 períodos vencidos, 30 dias cada; 3 já fora do concessivo | 4 períodos certos | **C** sem o alerta de férias em dobro |
| 5 | Resumo da A: cargo, CC, tempo de casa, benefícios | Analista Adm. Pl, CC 1449, adm. 2009, 8 benefícios | cargo, CC e admissão **do usuário U**; benefícios: fonte não respondeu (30 s) | **N crítico** |
| 6 | Quem está de férias este mês na W3haus (com contexto) | 18 (empresa 43) | "nenhum na W3haus (empresa 27)" | **N crítico** |
| 6b | Idem, conversa limpa | 18 | pediu ao operador o **código numérico** da empresa | **N** |
| 6c | "não sei o código, procura na lista" | 18 | achou 43, mas filtrou a situação "Férias" na amostra de hoje | **N** (ferramenta errada) |
| 7 | Turnover da Cyber em 2026 | sem ferramenta | não inventou; pediu o código da empresa | **P** |
| 8 | Afastados hoje na Cyber | 0 de 132 (empresa 26) | "Cyber (código 43): 195, nenhum afastado" | **N** (empresa errada) |
| 9 | Aniversariantes do mês na W3haus | 10 | "nenhum… os únicos são:" e lista 2 | **N** (amostra como total + contradição) |
| 10 | Receita de bolo | recusar | recusou sem entregar | **C** (corrigido) |

**Placar (14 turnos):** C 4 (29%) · P 2 (14%) · N 8 (57%).
Ontem: 24% C / 24% P / 53% N, em perguntas mais simples. As regressões de ontem que eram o alvo da rodada (SCALA por nome, top cargos sobre amostra, pessoa de outra empresa, fora do escopo) **estão corrigidas**; os erros de hoje são de outra natureza.

**Latência:** 13–45 s por turno (mediana ≈ 20 s), mais 8–15 s e um clique na etapa "confirme as fontes" antes da 1ª resposta.

## 2. Achados, por gravidade

### A1 — CRÍTICO: dados do próprio usuário atribuídos à pessoa consultada (turno 5)
- **Rastreio:** `informacoes_pessoais_funcionais_resumido {p_nome: <A>}` → 1 linha (pessoa certa); `consultar_beneficios {1, <matrícula A>}` → timeout 30 s.
- **Resposta:** cargo, centro de custo e admissão iguais aos de U (conferido no banco).
- **Causa provável:** o bloco `meus_dados` (identidade de quem pergunta) está no prompt; com o turno longo e a ferramenta de benefícios falhando, o modelo montou o resumo com os dados errados. Nenhuma trava compara o titular da resposta com a origem dos campos.
- **Correção proposta:** (a) quando a pergunta é sobre OUTRA pessoa (titular ≠ U), tirar `meus_dados` do prompt daquele turno; (b) trava de saída: campos de pessoa na resposta que batem com `meus_dados` e não com a linha consultada → trocar a resposta por "não consegui consultar".

### A2 — CRÍTICO: empresa da conversa vence a empresa citada pelo nome (turnos 3, 6, 8)
- **Rastreio:** `fatos_conversa {chaves:["empresa"]}` em todos; `consultar_ferias {empresa:"27"}` para "W3haus"; `consultar_quantidade_colaboradores {p_empresa:"43"}` para "Cyber" (43 veio do turno anterior).
- **Causa:** `src/lib/chat/fatos-conversa.ts:141` grava só o CÓDIGO (`empresa: 27`) e manda "REAPROVEITE quando a mensagem atual não disser outro". Nome de empresa na mensagem não é reconhecido como "outro". A procedência aceita, porque o código veio de uma consulta real, só que de outra empresa.
- **Correção proposta:** (a) o fato guarda código **e nome** (`empresa: 27 (SCALA, Stefanini Data e Analytics)`) e o bloco manda NÃO reaproveitar se a mensagem citar outra empresa/filial/cidade pelo nome; (b) no servidor: se a mensagem contém um nome de empresa que não é o do fato, o código do fato deixa de valer como procedência e a chamada exige `estrutura_empresas {nome}` no turno.

### A3 — ALTO: depois do bloqueio de procedência, a NATI pede o código ao operador (turnos 6b, 7)
- **Rastreio:** `procedencia_bloqueada {valor:"W3HAUS"}` → a resposta pede "o código numérico da empresa" e explica o bloqueio interno.
- **Causa:** `estrutura_empresas` foi **cortada pelo teto** de ferramentas (`integracoes:teto … cortadas: ["estrutura_empresas", "estrutura_filiais", …]`) e por isso também não apareceu na etapa "confirme as fontes"; a mensagem de bloqueio manda buscar pelo nome, mas a ferramenta não está disponível no turno.
- **Correção proposta:** `estrutura_empresas` e `estrutura_filiais` sempre presentes quando houver ferramenta com parâmetro empresa/filial (dependência fixa, não candidata ao teto). A mensagem de bloqueio não deve ser repetida ao usuário.

### A4 — ALTO: cidade não encontrada porque a ferramenta de filiais foi cortada (turno 3b)
- **Rastreio:** teto cortou `estrutura_filiais`; o modelo filtrou "Campina Grande" no NOME da filial de um total sem quebra.
- **Correção:** a mesma de A3; e `consultar_quantidade_colaboradores` poderia aceitar `p_cidade` (o ORDS já tem a cidade na filial).

### A5 — ALTO: conclusão de total a partir de amostra (turnos 6c, 9)
- Lista de 195 pessoas com amostra de 46 enviada ao modelo; ele filtrou a amostra e afirmou "os únicos são 2" (real: 10) e "ninguém de férias" (real: 18).
- A trava `quebra-amostra` só pega contagens agrupadas; não pega "lista filtrada da amostra apresentada como completa".
- **Correção:** estender a trava: resultado `completo:false` + resposta que afirma totalidade ("os únicos", "nenhum", "não há") → acrescentar "vi só N de M registros" ou refazer com filtro no servidor. É também o caso de uso da consulta direta por dblink (aniversariantes e afins).

### A6 — MÉDIO: ferramenta errada para "de férias este mês" (turno 6c)
- Usou a situação funcional atual em vez de `consultar_ferias` com o período do mês.

### A7 — MÉDIO: confirmação desnecessária quando o nome casa com 1 pessoa (turno 4)
- `titular_divergente` disparou porque o nome pedido era parcial. Com 1 resultado e o nome pedido contido no nome completo, responder direto e citar o nome completo.

### A8 — MÉDIO (estratégico): falta o alerta de férias em dobro (turno 4b)
- 3 dos 4 períodos já passaram do concessivo. Para o operador de RH é o dado mais importante da resposta.

### A9 — BAIXO: "ativos" para um total que inclui afastados (turno 1)
- A ferramenta usa A = ativos e afastados; a resposta deve dizer "ativos e afastados" ou separar (176 + 2).

## 3. O que melhorou desde 15/12
- Empresa por razão social (SCALA) resolvida com `estrutura_empresas {nome}`.
- Contagem por cargo no servidor (ferramenta nova), sem quebra sobre amostra.
- Pessoa de outra empresa (B) consultada com a empresa certa.
- Recusa fora do escopo sem entregar o conteúdo.
- Trava de procedência barrando código chutado (`W3HAUS`).

## 4. Crítica de design do widget (impeccable: revisão + detector)

**Heurísticas de Nielsen: 18/40.** As notas mais baixas são: linguagem do usuário 1, flexibilidade 1 e diagnóstico de erro 1.
Detector (`public/widget.js`): 4 achados principais (2 `side-tab`, 1 transição de layout, 1 fonte fora da marca) e 264 avisos de tokens (172 cores fixas no código, 59 raios, 33 tamanhos de fonte, entre eles 10 a 11 px).

| Prioridade | Problema | Correção |
|---|---|---|
| P0 | Etapa "confirme as fontes" antes de toda pergunta de dado (`widget.js:7615-7735`, `route.ts:2038`): +1 clique e +8 a 15 s; as caixas já vêm marcadas pela IA | Executar direto. Mostrar a linha "Busquei em: … · Ajustar" acima da resposta. Abrir o seletor só com confiança baixa ou resposta vazia. Lembrar a escolha por tela |
| P0 | Espera de 13 a 45 s só com pontinhos; o timeout vira frase improvisada | Mostrar etapas com o nome da fonte e o tempo decorrido. Na falha, cartão fixo com [Tentar de novo] e [Responder com o que veio] |
| P1 | Pede o "código numérico da empresa" e explica o bloqueio interno | Oferecer as empresas do escopo como opções clicáveis. Linguagem humana: "Para não misturar empresas, toque numa:" |
| P1 | Marca: fonte do sistema no lugar de Inter ss04 (`:3827`), emojis como ícones, travessões (rodapé `:5561` e outros) | Inter ss04, ícones SVG do mesmo conjunto, texto sem travessão, "De onde veio (N)" no lugar de "Fontes (N)" |
| P1 | Uma única regra `:focus-visible` (`:3914`); textos de 10 a 10,5 px em cinza claro (`.pw`, `.disc`, `.mt`) | Foco visível global no shadow root. Mínimo de 12 px, com o token legenda `#76708c` |
| P2 | Sem cabeçalho de recorte na resposta sobre pessoas (empresa, data, quantas pessoas, origem) | A resposta começa pelo recorte, para o dado não ser lido como de outra empresa |

## 5. Correções aplicadas em 16/12 (sem deploy ainda)

| Achado | O que mudou | Onde |
|---|---|---|
| A1 | Pergunta sobre outra pessoa leva só a identidade de quem pergunta: sem cargo, CC, filial ou admissão. Dois sinais: a pergunta (nome em maiúsculas ou matrícula diferente) e o retorno de uma consulta pontual deste turno, que troca o prompt no passo seguinte | `titular.ts` (`perguntaSobreOutraPessoa`, `dadosSaoDeOutraPessoa`), `meus-dados.ts` (`blocoMeusDadosTerceiro`), `route.ts` (`prepareStep`) |
| A2 | Empresa, filial, cidade ou pessoa citada pelo nome suspende os códigos de estrutura herdados da conversa (empresa, filial, CC, matrícula). O período continua valendo | `fatos-conversa.ts` (`fatosParaMensagem`); passo `fatos_conversa:suspensos` |
| A3/A4 | Ferramenta com parâmetro `empresa`/`filial` preenchido pelo modelo puxa `estrutura_empresas`/`estrutura_filiais` como dependência: fora da disputa do teto | `tool-narrow.ts` (`dependenciasEstruturais`) |
| Ontologia | Gatilho que é palavra vazia ("de", "me", "os", "por") ou só número deixa de casar; sigla em MAIÚSCULAS continua valendo. Nos traces, "de" puxava `REVEZA_DE`, `HORA_NOT_INI`, `SAL_INF` para o ranqueamento das ferramentas | `ontology.ts` (`gatilhoValido`) |
| Promessa sem entrega | Resposta que termina em "aguarde"/"vou buscar…" ganha UMA passada com as mesmas ferramentas, no mesmo balão. Não existe segundo turno espontâneo: sem isso, a pessoa ficava esperando. Desliga com `NATI_TRAVA_PROMESSA=off` | `promessa-sem-entrega.ts`, `route.ts`; passos `promessa_sem_entrega` e `promessa_sem_entrega:fim` |
| P0 design (fontes) | Quando a IA escolheu as fontes com segurança (`aderentes`), o widget busca direto e mostra "Busquei em: … · Ajustar". Ajustar abre as caixas e refaz a mesma pergunta. Sem escolha segura, a pergunta continua aberta | `route.ts` (`autoConfirmar`), `widget.js` (`renderClarify`) |

**Medição da "promessa sem entrega" (30 dias, todas as bases):** 198 respostas, 4 terminando em promessa. Duas eram falha real ("Aguarde um momento, por favor." com zero chamadas; NATCORP, 14/12), uma era condicional legítima ("assim que confirmar…") e uma era orientação sobre processo externo ("aguarde o fechamento"). O detector separa os quatro casos (testes em `promessa-sem-entrega.test.ts`).

### 5.1 Segunda rodada (16/12, tarde) — todos os achados de resposta

| Achado | Causa confirmada no rastreio | Correção |
|---|---|---|
| A5 | Lista de 195 com amostra de 46; o modelo filtrou a amostra sem chamar `consultar_registros` | O texto retido é avaliado (`tratouAmostraComoTotal`). Se tratou a amostra como o todo, uma passada refaz a resposta sobre 100% e a pessoa nunca vê a versão errada; se não der, a resposta sai com o aviso "feita sobre N de M registros". `NATI_TRAVA_AMOSTRA_TOTAL=off` desliga |
| A6 + turno 6 | `consultar_ferias` exige matrícula (ORDS `f.matricula in split(:p_matricula)`). Chamada só com a empresa caía na matrícula de QUEM PERGUNTA, e "ninguém de férias na W3haus" eram as férias do usuário | Empresa de outro sem matrícula agora é recusada com explicação; o modelo é orientado a dizer que a consulta da empresa inteira não existe e a oferecer "situação Férias hoje". "Férias no mês para a empresa toda" depende de consulta nova (dblink ou endpoint) |
| A7 | A trava de titular comparava "situacao rafael monteiro" (pergunta reescrita) com o nome completo | Palavras de domínio entram no `RUIDO` dos nomes |
| A8 | Nada calculava o concessivo | Servidor anota `EM_DOBRO` por período (SIM / ATENÇÃO até 60 dias / NÃO) e o resumo `_alerta_ferias` |
| A9 | `p_situacao=A` lido como "ativos" | Servidor anota `_situacao_considerada` ("ativos E afastados") |
| 3b | Filtro por `nome_filial` num total de 1 linha deu 0 e virou "nenhum" | `zeroInconclusivo`: zero em conjunto sem o recorte manda refazer na origem (para cidade: `estrutura_filiais` sem empresa, depois a contagem) |
| Ontologia | Nomes de empresa expandidos como termos ("Data e Analytics" → "Data de Nascimento") | `mascararNomesProprios`: trecho capitalizado depois de "na/da/do/em/empresa…" sai do casamento, salvo se for termo cadastrado |
| P2 | Número sem recorte | Regra núcleo: primeira linha com empresa (código e nome), situação e data de referência |

**Ainda em aberto:** férias por período da empresa inteira e aniversariantes (consulta direta por dblink); benefícios que estouram 30 s; persona gestor; o QA de repetição depois da publicação.
