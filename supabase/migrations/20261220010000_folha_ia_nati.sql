-- ANÁLISE DA FOLHA COM IA PELA NATI (20/12/2026, pedido do Igor: "utilize a NATI em conjunto para realizar a conversa").
--
-- Do lado Oracle (natcorp-sistema/modernizacao-apex/banco/folha-ia/10_nati.sql + 11_nati_ords.sql):
-- NATCORP.PKG_IA_FOLHA_NATI lê a conferência colaborador a colaborador (IA_FOLHA_COLAB), o cubo de 16 dimensões
-- (IA_FOLHA_CUBO) e as análises da IA da folha (Gemini, IA_FOLHA_ANALISE) e pede análises novas pela fila
-- (PKG_IA_FOLHA_FILA, origem NATI). Endpoints consultas/v1/folha_ia_* no módulo chatbot de API_NATCORP.
--
-- Quem: SÓ o Painel do Operador (panel_scope PO=todos, demais = nenhum) e, no banco, quem tem no menu um programa de
-- conferência da folha (9181:230/50/55/58/143). Valores e matrícula de uma pessoa: só com F_ACESSO_SALARIO_APEX.
-- Identidade (painel, usuário, empresa) vem do token do widget — o modelo não a vê nem a troca.
--
-- A tela 9181:230 "Análise da folha com IA" chama a NATI com a pergunta pronta (widget.js: mensagem kb:perguntar).
--
-- Só na base natcorp (piloto da Folha Pronta: os objetos existem só na NATCORP de produção). Idempotente.
-- APLICAR SÓ DEPOIS de instalar 10_nati.sql e 11_nati_ords.sql na sys-oci-app.
-- Reversão: supabase/reverts/20261220010000_folha_ia_nati.revert.sql
-- Depois de aplicar: npm run embed:tools e npm run embed:tools:base.

insert into public.ai_tools (
  key, name, description, method, path_template, auth_type, params, response_hint, active,
  body_mode, guard, cache_ttl, loop, endpoint_kind, external_url, credential_id, system_prompt,
  always_include, panel_scope, exclude_self, cache_scope, search_terms, prioridade,
  grupo_ambiguidade, descricao_usuario, selecionavel_no_chat, identity_mode, protegida_de_bloqueio, acao_em_lista
)
select v.key, v.name, v.description, v.method, v.path_template, t.auth_type, (v.params || ']')::jsonb, v.response_hint, true,
       null, null, null, null, t.endpoint_kind, null, t.credential_id, s.prompt,
       false, '{"PO":"todos","PG":"nenhum","PC":"nenhum","PCAND":"nenhum"}'::jsonb, false, t.cache_scope, v.search_terms, t.prioridade,
       null, v.descricao_usuario, true, t.identity_mode, true, null
from public.ai_tools t
cross join (select
  'Você está conversando com um ANALISTA DE FOLHA sobre a conferência da folha de pagamento da competência aberta ' ||
  '(Folha Pronta). Regras: (1) Todo número vem das ferramentas folha_ia_*; nunca calcule nem invente valores, ' ||
  'nunca some colunas de recortes diferentes. (2) Comece pelo MACRO (folha_ia_resumo: totais, ponte da variação, ' ||
  'risco, a análise da IA da empresa) e desça ao MICRO conforme a pergunta: dimensão (filial, centro de custo, ' ||
  'sub-CC, unidade administrativa, atividade, unidade de negócio, CC contábil, cargo, função, situação, vínculo, ' ||
  'sindicato, jornada, horário, movimento) com folha_ia_recortes, pessoas com folha_ia_colaboradores e uma pessoa ' ||
  'com folha_ia_colaborador. (3) Explique SEMPRE pelos movimentos: admissões, desligamentos, quem saiu da folha sem ' ||
  'desligamento, férias, afastamentos, reajustes, horas extras, adicionais, variáveis e o NÃO EXPLICADO, que é onde ' ||
  'mora o erro provável. (4) Quando a pergunta pede uma CAUSA que os números não dizem ("por que o CC X subiu?"), ' ||
  'peça à IA da folha com folha_ia_pedir (recorte + a pergunta com as palavras do analista) e acompanhe com ' ||
  'folha_ia_situacao; enquanto roda, adiante o que os números já mostram. (5) Ao relatar hipóteses diga o tipo ' ||
  '(erro provável, parametrização, cadastro, processo, movimento legítimo), a probabilidade, o impacto em R$, como ' ||
  'verificar (tela) e a base legal quando houver. Se a validação vier com ATENÇÃO, avise que a IA citou algo fora ' ||
  'dos dados. (6) O índice de risco é heurístico (0 a 1), não é probabilidade estatística: diga "índice". ' ||
  '(7) Valores em R$ no formato R$1.234,56. Para comparar recortes ou mostrar a ponte, ofereça um gráfico ' ||
  '(montar_grafico) com os números que vieram. (8) Colaborador sem acesso ao salário: não insista nem deduza valores.'
  as prompt) s
cross join (values
  ('folha_ia_resumo', 'Folha com IA: resumo da folha conferida',
   'RESUMO DA FOLHA CONFERIDA da competência aberta (Folha Pronta): totais (pessoas, bruto, líquido, variação contra o ' ||
   'mês anterior), PONTE DA VARIAÇÃO (admissões, desligamentos, saiu da folha sem desligamento, férias, afastamentos, ' ||
   'reajustes, horas extras, adicionais, variáveis, outros, NÃO EXPLICADO), movimentos do mês, risco (alto/médio, R$ em ' ||
   'risco) e a ÚLTIMA ANÁLISE DA IA DA FOLHA para a empresa (resumo executivo, hipóteses com probabilidade, impacto, ' ||
   'causa, como verificar e base legal). Comece por aqui em qualquer conversa sobre conferir ou fechar a folha.',
   'GET', '/chatbot/consultas/v1/folha_ia_resumo',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
     {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"}',
   'Abra com 3 a 5 frases: quanto a folha variou, quanto disso os movimentos explicam, quanto NÃO está explicado e as ' ||
   'hipóteses de maior impacto. Ofereça descer por filial, centro de custo, cargo, sindicato ou ver os colaboradores.',
   E'conferir a folha\nanálise da folha\nfolha com IA\nfolha pronta\na folha está certa\nposso fechar a folha\nvariação da folha\npor que a folha subiu\npor que a folha caiu\ninconsistências da folha\nrisco na folha',
   'Resumo da folha conferida, com a variação explicada e as hipóteses da IA.'),
  ('folha_ia_recortes', 'Folha com IA: onde o risco se concentra',
   'RECORTES DA FOLHA (macro → micro) com a mesma ponte da variação: por FILIAL, CCUSTO (centro de custo), SUB_CCUSTO, ' ||
   'UNID_ADM (unidade administrativa), ATIVIDADE, UN_NEGOCIO (unidade de negócio), CC_CONTABIL, CARGO, FUNCAO, ' ||
   'SITUACAO (situação funcional), VINCULO, SINDICATO, JORNADA, HORARIO ou MOVIMENTO. Sem dimensão = os recortes de ' ||
   'maior prioridade de todas as dimensões ("onde o risco se concentra"). busca = parte do nome (ex.: "matriz", ' ||
   '"motorista") ou o código. Devolve colaboradores, em risco, bruto, variação, não explicado, valor em risco e ' ||
   'concentração (>1 = mais risco que a fatia de pessoas). Use também para achar a CHAVE antes de folha_ia_pedir.',
   'GET', '/chatbot/consultas/v1/folha_ia_recortes',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
     {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"dimensao","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"FILIAL, CCUSTO, SUB_CCUSTO, UNID_ADM, ATIVIDADE, UN_NEGOCIO, CC_CONTABIL, CARGO, FUNCAO, SITUACAO, VINCULO, SINDICATO, JORNADA, HORARIO ou MOVIMENTO. Vazio = todas."},
     {"nome":"busca","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Parte do nome ou o código do recorte."},
     {"nome":"limite","tipo":"number","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Quantos recortes (padrão 15, máximo 60)."}',
   'Mostre em tabela: nome, pessoas, variação, não explicado, valor em risco e concentração. Destaque o maior não explicado.',
   E'folha por filial\nfolha por centro de custo\nqual centro de custo\nonde está o risco da folha\nfolha por cargo\nfolha por sindicato\nfolha por jornada\nqual filial variou\nsub centro de custo\nunidade de negócio\ncentro de custo contábil',
   'Mostra a folha por filial, centro de custo, cargo, sindicato e outras dimensões.'),
  ('folha_ia_colaboradores', 'Folha com IA: colaboradores com maior risco',
   'COLABORADORES COM MAIOR ÍNDICE DE RISCO na folha conferida (índice ≥ 0,4), da empresa inteira ou de UM recorte ' ||
   '(dimensao + chave, a chave vem de folha_ia_recortes). Traz cargo, centro de custo, movimento, motivo principal, ' ||
   'índice, variação, não explicado, valor em risco e achados das regras. Matrícula e valores só para quem tem acesso ' ||
   'ao salário da pessoa.',
   'GET', '/chatbot/consultas/v1/folha_ia_colaboradores',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
     {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"dimensao","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Dimensão do recorte (como em folha_ia_recortes). Vazio = empresa inteira."},
     {"nome":"chave","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Chave do recorte (de folha_ia_recortes)."},
     {"nome":"limite","tipo":"number","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Quantos (padrão 15, máximo 50)."}',
   'Tabela com matrícula, cargo, movimento, motivo, índice, não explicado e valor em risco. Ofereça abrir um deles.',
   E'quais colaboradores\nquem está com erro na folha\ncolaboradores com risco\nfuncionários com problema na folha\nquem devo conferir',
   'Mostra os colaboradores com maior risco de erro na folha.'),
  ('folha_ia_colaborador', 'Folha com IA: conferir um colaborador',
   'CONFERÊNCIA DE UM COLABORADOR pela matrícula: a ponte da variação dele, a comparação VERBA A VERBA (mês atual × ' ||
   'anterior × média de 6 meses), a mediana dos pares (mesmo cargo × sindicato × jornada) e os achados das regras. ' ||
   'O dossiê é anônimo (sem nome, CPF ou salário contratual). Só para quem tem acesso ao salário da pessoa.',
   'GET', '/chatbot/consultas/v1/folha_ia_colaborador',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
     {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"matricula","tipo":"number","local":"query","origem":"modelo","obrigatorio":true,"descricao":"Matrícula do colaborador."}',
   'Explique as verbas que mais mudaram e por quê (movimento, férias, afastamento, reajuste). Para uma causa, ofereça folha_ia_pedir com dimensao COLABORADOR.',
   E'conferir a folha do colaborador\nfolha da matrícula\npor que o salário dele mudou\nverba a verba\ncomparar folha do funcionário',
   'Confere a folha de um colaborador, verba a verba.'),
  ('folha_ia_pedir', 'Folha com IA: pedir análise à IA da folha',
   'PEDE UMA ANÁLISE NOVA À IA DA FOLHA (Gemini, sobre o dossiê anônimo do recorte) — para causas que os números não ' ||
   'dizem sozinhos ou uma pergunta específica do analista. dimensao EMPRESA (padrão), FILIAL, CCUSTO, SUB_CCUSTO, ' ||
   'UNID_ADM, ATIVIDADE, UN_NEGOCIO, CC_CONTABIL, CARGO, FUNCAO, SITUACAO, VINCULO, SINDICATO, JORNADA, HORARIO, ' ||
   'MOVIMENTO ou COLABORADOR (chave = matrícula); chave de folha_ia_recortes; pergunta com as palavras do analista. ' ||
   'Volta o número do PEDIDO na hora; a análise leva de 20 a 70 s: em seguida chame folha_ia_situacao.',
   'POST', '/chatbot/consultas/v1/folha_ia_pedir',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
     {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"dimensao","tipo":"string","local":"body","origem":"modelo","obrigatorio":false,"descricao":"Dimensão do recorte. Padrão EMPRESA."},
     {"nome":"chave","tipo":"string","local":"body","origem":"modelo","obrigatorio":false,"descricao":"Chave do recorte (obrigatória fora de EMPRESA)."},
     {"nome":"pergunta","tipo":"string","local":"body","origem":"modelo","obrigatorio":false,"descricao":"A pergunta do analista, com as palavras dele (até 2000 caracteres)."}',
   'Diga que a IA da folha está analisando (até 1 minuto) e chame folha_ia_situacao com o número do pedido.',
   E'analisar a folha com IA\npedir análise da IA\npor que esse centro de custo\ninvestigar a folha\nexplicar a variação\nqual a causa',
   'Pede à IA da folha uma análise nova de um recorte ou de uma pergunta sua.'),
  ('folha_ia_situacao', 'Folha com IA: resultado do pedido',
   'RESULTADO DE UM PEDIDO à IA da folha (número de folha_ia_pedir). Espera até 10 s se ainda roda. Pronto = a análise ' ||
   'inteira (resumo executivo, leitura da variação, hipóteses, próximos cortes, perguntas sugeridas, limitações) e as ' ||
   'referências H#/C# traduzidas para o recorte real. Se ainda estiver RODANDO, chame de novo (no máximo 6 vezes).',
   'GET', '/chatbot/consultas/v1/folha_ia_situacao',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
     {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"pedido","tipo":"number","local":"query","origem":"modelo","obrigatorio":true,"descricao":"Número do pedido (de folha_ia_pedir)."},
     {"nome":"espera","tipo":"number","local":"query","origem":"fixo","obrigatorio":false,"descricao":"","valorFixo":"10"}',
   'Relate as hipóteses da maior para a menor, trocando H#/C# pelo nome do recorte das referências.',
   E'resultado da análise da folha\na análise ficou pronta\no que a IA concluiu',
   'Mostra o resultado de uma análise pedida à IA da folha.'),
  ('folha_ia_analise', 'Folha com IA: abrir uma análise gravada',
   'ABRE UMA ANÁLISE JÁ GRAVADA da IA da folha pelo número (id_analise que aparece em folha_ia_resumo → ' ||
   'analises_recentes): hipóteses, evidências e referências H#/C# traduzidas.',
   'GET', '/chatbot/consultas/v1/folha_ia_analise',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
     {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"analise","tipo":"number","local":"query","origem":"modelo","obrigatorio":true,"descricao":"Número da análise (id_analise)."}',
   'Relate as hipóteses da maior para a menor, com o recorte pelo nome.',
   E'abrir análise da folha\nanálise anterior da folha\nver a análise número',
   'Abre uma análise da folha já feita pela IA.')
) as v(key, name, description, method, path_template, params, response_hint, search_terms, descricao_usuario)
where t.key = 'consultar_sql'
  and not exists (select 1 from public.ai_tools x where x.key = v.key);

insert into public.ai_base_tools (base_id, tool_id, enabled)
select b.id, n.id, true
from public.ai_bases b
join public.ai_tools n on n.key like 'folha\_ia\_%' escape '\'
where b.base_code = 'natcorp'
  and not exists (select 1 from public.ai_base_tools x where x.base_id = b.id and x.tool_id = n.id);

insert into public.ai_agent_tools (agent_id, tool_id)
select a.agent_id, n.id
from public.ai_agent_tools a
join public.ai_tools o on o.id = a.tool_id and o.key = 'consultar_sql'
join public.ai_tools n on n.key like 'folha\_ia\_%' escape '\'
where not exists (select 1 from public.ai_agent_tools x where x.agent_id = a.agent_id and x.tool_id = n.id);
