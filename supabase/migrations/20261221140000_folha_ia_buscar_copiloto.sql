-- COPILOTO DA ANÁLISE DA FOLHA NA NATI (21/12/2026). Pedido do Igor: achar EXATAMENTE quais colaboradores estão num
-- grupo (ex.: filial com uma verba de 5% de risco) e a IA comentar cada resultado, cruzando com férias, faltas,
-- benefícios etc., citando as pessoas. Decisão dele em 21/12: "A NATI pode se comunicar com código e nome de tudo,
-- inclusive de pessoas" — a busca devolve nome e matrícula (só para quem tem acesso ao salário da pessoa).
--
-- Oracle (natcorp-sistema/modernizacao-apex/banco/folha-ia/18_copiloto.sql): PKG_IA_FOLHA_COPILOTO.buscar e o endpoint
-- consultas/v1/folha_ia_buscar no módulo chatbot de cada base (NATCORP de produção e as 8 de homologação).
-- Aqui: a ferramenta folha_ia_buscar (mesma autenticação e escopo das folha_ia_*), a regra (9) no prompt das
-- ferramentas da folha e a ligação com as bases. Idempotente.
-- Reversão: supabase/reverts/20261221140000_folha_ia_buscar_copiloto.revert.sql
-- Depois de aplicar: npm run embed:tools e npm run embed:tools:base -- <base> para cada base da lista.

insert into public.ai_tools (
  key, name, description, method, path_template, auth_type, params, response_hint, active,
  body_mode, guard, cache_ttl, loop, endpoint_kind, external_url, credential_id, system_prompt,
  always_include, panel_scope, exclude_self, cache_scope, search_terms, prioridade,
  grupo_ambiguidade, descricao_usuario, selecionavel_no_chat, identity_mode, protegida_de_bloqueio, acao_em_lista
)
select 'folha_ia_buscar', 'Folha com IA: investigar colaboradores (filtros cruzados)',
       'BUSCA DE COLABORADORES DA FOLHA CONFERIDA CRUZANDO FILTROS: filial, centro de custo, cargo, sindicato, situação, ' ||
       'movimento, VERBA DO MÊS (código da verba), regra com pendência aberta, FAIXA DE RISCO em % (risco_min/risco_max, ' ||
       'ex.: 0 a 10 para "5% de risco"), só com pendência, nome ou matrícula. Devolve o grupo COMPARADO COM A EMPRESA ' ||
       '(% em férias, afastados, com faltas no mês e no mês anterior, com pendência, admitidos, com reajuste, risco alto), ' ||
       'os motivos, as verbas que aparecem muito mais no grupo e a FICHA de cada pessoa (nome, matrícula, cargo, situação, ' ||
       'férias, afastamento, faltas, atestados em 90 dias, benefícios do mês, bruto × anterior × média de 6 meses, valor da ' ||
       'verba pesquisada, pendências abertas). Nome, matrícula e valores só para quem tem acesso ao salário da pessoa.',
       'GET', '/chatbot/consultas/v1/folha_ia_buscar', t.auth_type,
       '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
         {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
         {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
         {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
         {"nome":"filial","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código da filial (de folha_ia_recortes, dimensão FILIAL)."},
         {"nome":"centro_custo","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código do centro de custo."},
         {"nome":"cargo","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código do cargo."},
         {"nome":"sindicato","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código do sindicato."},
         {"nome":"situacao","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código da situação (01 ativo, 10 INSS etc.)."},
         {"nome":"movimento","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"CONTINUO, ADMISSAO, DESLIGAMENTO, AUSENTE, AFASTAMENTO, RETORNO, NOVO_SEM_HIST ou VOLTOU."},
         {"nome":"verba","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código da verba paga no mês (o evento de folha)."},
         {"nome":"regra","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código da regra com pendência aberta (R01, F01, J01, C02...)."},
         {"nome":"risco_min","tipo":"number","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Índice de risco mínimo em % (0 a 100)."},
         {"nome":"risco_max","tipo":"number","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Índice de risco máximo em % (0 a 100)."},
         {"nome":"so_pendencias","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"S = só quem tem pendência aberta."},
         {"nome":"busca","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Parte do nome ou a matrícula."},
         {"nome":"limite","tipo":"number","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Quantos (padrão 30, máximo 200)."},
         {"nome":"inicio","tipo":"number","local":"query","origem":"modelo","obrigatorio":false,"descricao":"A partir de qual (paginação)."}]'::jsonb,
       'Comente o grupo contra a empresa, cite as pessoas pelo nome com o contexto delas e sugira o próximo cruzamento.', true,
       null, null, null, null, t.endpoint_kind, null, t.credential_id, t.system_prompt,
       false, t.panel_scope, false, t.cache_scope,
       E'quais colaboradores\nquem são\nme mostre os colaboradores\nlistar funcionários da filial\nquem recebeu a verba\nquem está com risco\ninvestigar\ncruzar\nquem está de férias e teve faltas',
       t.prioridade, null, 'Encontra exatamente quais colaboradores estão num grupo e comenta o resultado.', true, t.identity_mode, true, null
  from public.ai_tools t
 where t.key = 'folha_ia_colaboradores'
   and not exists (select 1 from public.ai_tools x where x.key = 'folha_ia_buscar');

-- Seleção (teste de 21/12): com a descrição técnica a busca ficava em 0,597, abaixo do piso de 0,6, e o modelo
-- repetia folha_ia_colaboradores aumentando o limite. A descrição abre com a pergunta do analista, e a antiga
-- aponta para a nova quando há filtro cruzado. Idempotente (só reescreve texto).
update public.ai_tools
   set name = 'Folha com IA: quais colaboradores estão no grupo (filial, verba, faixa de risco) — investigar',
       description = 'QUAIS SÃO EXATAMENTE OS COLABORADORES de um grupo da folha conferida, com a IA comentando: ' ||
       '"quem da filial 1 está com índice de risco entre 30% e 60%", "quem recebeu a verba 530 na filial 2", ' ||
       '"colaboradores do cargo X afastados com pendência", "quem tem risco de 5%", "investigue esse grupo", ' ||
       '"o que esses colaboradores têm em comum". Cruza filtros (filial, centro de custo, cargo, sindicato, situação, ' ||
       'movimento, VERBA DO MÊS, regra com pendência, FAIXA DE ÍNDICE DE RISCO em %, só com pendência, nome ou matrícula) ' ||
       'e devolve o grupo COMPARADO COM A EMPRESA (% em férias, afastados, faltas no mês e no anterior, pendências, ' ||
       'admitidos, reajuste, risco alto), as verbas que aparecem muito mais no grupo e a FICHA de cada pessoa (nome, ' ||
       'matrícula, cargo, situação, férias, afastamento, faltas, atestados, benefícios, bruto × anterior × média de 6 ' ||
       'meses, valor da verba, pendências). Prefira esta à folha_ia_colaboradores sempre que houver faixa de risco, ' ||
       'verba, cargo, situação, movimento, pendência ou nome. Nome e valores só para quem tem acesso ao salário.',
       search_terms = E'quais colaboradores da filial\nquem são os colaboradores com risco entre\níndice de risco entre 30% e 60%\nfaixa de risco\ncolaboradores com 5% de risco\nquem recebeu a verba\ninvestigue os colaboradores\ninvestigar o grupo\no que eles têm em comum\nquem conferir primeiro\ncruzar filial e verba\nquem está de férias e teve faltas\nafastados com pendência\nlistar funcionários do grupo'
 where key = 'folha_ia_buscar';

update public.ai_tools
   set description = description || ' Para FILTRAR (faixa de índice de risco, verba do mês, cargo, situação, ' ||
       'movimento, pendência ou nome) e comparar o grupo com a empresa, use folha_ia_buscar.'
 where key = 'folha_ia_colaboradores'
   and description not like '%use folha_ia_buscar%';

-- a regra (9) no prompt de todas as ferramentas da folha
update public.ai_tools
   set system_prompt = system_prompt ||
       ' (9) COPILOTO: para saber EXATAMENTE quem está num grupo (filial + verba do mês + faixa de risco + situação + ' ||
       'pendência…), use folha_ia_buscar. A cada resultado, comente como um analista sênior ao lado do usuário: o que o ' ||
       'grupo tem em comum, o que destoa da empresa (grupo_pct × empresa_pct), as verbas que aparecem muito mais no grupo, ' ||
       'e cite as pessoas pelo NOME e matrícula, quando vierem, com o contexto de cada uma (férias, faltas no mês anterior, ' ||
       'afastamento, atestados, benefícios, bruto contra a média de 6 meses, pendências). Ex.: "Maria Souza (matrícula ' ||
       '1234) está de férias, teve 4 faltas no mês anterior e recebeu R$450,00 de benefícios". Sempre relacione com o ' ||
       'total e com os outros indicadores (resumo, panorama das frentes) e termine sugerindo o próximo cruzamento. ' ||
       'Quem vier "sem acesso ao salário": não deduza nome nem valores.'
 where key like 'folha\_ia\_%' escape '\'
   and system_prompt not like '%(9) COPILOTO%';

-- ligada onde as folha_ia_* já estão (natcorp e as bases de homologação)
insert into public.ai_base_tools (base_id, tool_id, enabled)
select b.id, n.id, true
  from public.ai_bases b
  join public.ai_tools n on n.key = 'folha_ia_buscar'
 where b.base_code in ('natcorp', 'natcorp-dev', 'incor-dev', 'leadec-dev', 'saude-dev', 'stefanini-dev', 'redeflex-dev',
                       'c100-dev', 'realfood-dev')
   and not exists (select 1 from public.ai_base_tools x where x.base_id = b.id and x.tool_id = n.id);

-- curadoria: os mesmos agentes das demais folha_ia_* (sem isto a ferramenta é descartada antes do ranking,
-- em silêncio, nas bases que têm agentes — achado no teste de 21/12)
insert into public.ai_agent_tools (agent_id, tool_id)
select a.agent_id, n.id
  from public.ai_agent_tools a
  join public.ai_tools o on o.id = a.tool_id and o.key = 'folha_ia_colaboradores'
  join public.ai_tools n on n.key = 'folha_ia_buscar'
 where not exists (select 1 from public.ai_agent_tools x where x.agent_id = a.agent_id and x.tool_id = n.id);
