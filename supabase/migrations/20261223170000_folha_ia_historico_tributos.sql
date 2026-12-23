-- FOLHA COM IA: histórico das análises e INSS/IRRF/FGTS pela tabela oficial (23/12/2026).
-- Duas ferramentas novas, só de LEITURA, com os mesmos dados que a tela "Análise da folha com IA" (9181:230) mostra:
--   folha_ia_historico: série mês a mês da empresa (colaboradores, bruto, líquido, encargos, achados) e a lista dos
--                       diagnósticos gravados por competência — para comparar meses e achar quando algo começou.
--   folha_ia_tributos : a conferência de INSS, IRRF e FGTS de uma competência contra a tabela OFICIAL com vigência
--                       (conferidos, iguais, divergentes, soma e maior diferença por tributo), a série desses números,
--                       as tabelas legais do sistema que não batem com a oficial e as referências oficiais vigentes.
--                       Só números da empresa: nada de pessoa.
-- Oracle: ORDS consultas/v1/folha_ia_historico e folha_ia_tributos (natcorp-sistema/.../folha-ia/24_nati_historico_tributos.sql),
-- instaladas nas 8 homologações e na produção da NATCORP.
-- Idempotente. Reversão: supabase/reverts/20261223170000_folha_ia_historico_tributos.revert.sql
-- Depois de aplicar: npm run embed:tools e npm run embed:tools:base -- <base> para cada base que tem as folha_ia_*.

insert into public.ai_tools (
  key, name, description, method, path_template, auth_type, params, response_hint, active,
  body_mode, guard, cache_ttl, loop, endpoint_kind, external_url, credential_id, system_prompt,
  always_include, panel_scope, exclude_self, cache_scope, search_terms, prioridade,
  grupo_ambiguidade, descricao_usuario, selecionavel_no_chat, identity_mode, protegida_de_bloqueio, acao_em_lista
)
select 'folha_ia_historico', 'Folha com IA: histórico dos meses',
       'HISTÓRICO DA FOLHA CONFERIDA, MÊS A MÊS (até 18 meses): para cada competência, colaboradores, bruto, ' ||
       'descontos, líquido, encargos e quantos achados a conferência encontrou, e a lista dos diagnósticos da IA ' ||
       'gravados (id da análise e competência). Use para comparar um mês com os anteriores, achar quando um ' ||
       'aumento ou um problema começou e se repetiu, e para escolher a análise de um mês passado (depois abra com ' ||
       'folha_ia_analise). Só números da empresa, nada de pessoa.',
       'GET', '/chatbot/consultas/v1/folha_ia_historico', t.auth_type,
       ('[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
         {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
         {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
         {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"}]')::jsonb,
       'Mostre a série em tabela (competência, colaboradores, bruto, líquido, encargos, achados) e, quando fizer ' ||
       'sentido, um gráfico de linha do bruto e do líquido. Aponte o mês em que algo mudou e quanto. Para o ' ||
       'diagnóstico de um mês, use o id da lista em folha_ia_analise.',
       true, null, null, null, null, t.endpoint_kind, null, t.credential_id, t.system_prompt,
       false, t.panel_scope, false, t.cache_scope,
       E'histórico da folha\nfolha dos últimos meses\ncomparar a folha com o mês passado\nevolução da folha\n' ||
       E'quando a folha começou a subir\nanálises anteriores da folha\ndiagnóstico de meses passados\nfolha de 12 meses',
       t.prioridade, null, 'Compara a folha conferida mês a mês e lista os diagnósticos anteriores.', true, t.identity_mode, true, null
from public.ai_tools t
where t.key = 'folha_ia_resumo'
  and not exists (select 1 from public.ai_tools x where x.key = 'folha_ia_historico');

insert into public.ai_tools (
  key, name, description, method, path_template, auth_type, params, response_hint, active,
  body_mode, guard, cache_ttl, loop, endpoint_kind, external_url, credential_id, system_prompt,
  always_include, panel_scope, exclude_self, cache_scope, search_terms, prioridade,
  grupo_ambiguidade, descricao_usuario, selecionavel_no_chat, identity_mode, protegida_de_bloqueio, acao_em_lista
)
select 'folha_ia_tributos', 'Folha com IA: INSS, IRRF e FGTS pela tabela oficial',
       'INSS, IRRF E FGTS CONFERIDOS PELA TABELA OFICIAL COM VIGÊNCIA: para a competência (vazia = a aberta), ' ||
       'quantos colaboradores foram conferidos, quantos batem e quantos divergem em cada tributo, a soma e a maior ' ||
       'diferença; a série desses números nos meses anteriores; as TABELAS LEGAIS do sistema (faixas de INSS e ' ||
       'IRRF, salário mínimo, salário-família, redutor do IRRF) que não batem com a oficial, por UF e vigência; e ' ||
       'as referências oficiais vigentes (alíquotas, faixas, dedução por dependente, teto). Só números da empresa, ' ||
       'nada de pessoa.',
       'GET', '/chatbot/consultas/v1/folha_ia_tributos', t.auth_type,
       ('[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
         {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
         {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
         {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
         {"nome":"competencia","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Competência no formato MM/AAAA (ex.: 10/2026). Vazio = a competência aberta."}]')::jsonb,
       'Diga por tributo: conferidos, iguais, divergentes e a soma da diferença, em tabela. Se houver tabela legal ' ||
       'do sistema diferente da oficial, diga qual (tributo, UF, vigência, valor do sistema × oficial) e que a ' ||
       'correção é na tabela legal do sistema. Cite a norma só pelo nome (lei, portaria). Divergência por pessoa ' ||
       'está em folha_ia_pendencias.',
       true, null, null, null, null, t.endpoint_kind, null, t.credential_id, t.system_prompt,
       false, t.panel_scope, false, t.cache_scope,
       E'INSS está certo\nconferir IRRF\nimposto de renda da folha\nFGTS da folha\ntabela do INSS\ntabela do imposto de renda\n' ||
       E'redutor do imposto de renda\ntabela legal desatualizada\nalíquota do INSS\nteto do INSS\nsalário mínimo da tabela\n' ||
       E'divergência de INSS\ndivergência de IRRF\nencargos conferidos',
       t.prioridade, null, 'Confere INSS, IRRF e FGTS da folha pela tabela oficial e aponta tabela legal desatualizada.', true, t.identity_mode, true, null
from public.ai_tools t
where t.key = 'folha_ia_resumo'
  and not exists (select 1 from public.ai_tools x where x.key = 'folha_ia_tributos');

-- a regra vale para todas as ferramentas da folha (a instrução é a mesma em todas)
update public.ai_tools
   set system_prompt = system_prompt ||
       ' (11) Para comparar meses ou achar quando algo começou, use folha_ia_historico; para o diagnóstico de um ' ||
       'mês passado, folha_ia_analise com o id da lista. Para "o INSS/IRRF/FGTS está certo?", use ' ||
       'folha_ia_tributos: diga conferidos, iguais e divergentes por tributo e, se a tabela legal do sistema ' ||
       'estiver diferente da oficial, qual e a vigência. A pessoa a pessoa está em folha_ia_pendencias. Você não ' ||
       'corrige tabela nenhuma; quem corrige é o analista.'
 where key like 'folha\_ia\_%' escape '\' and system_prompt not like '%(11) Para comparar meses%';

-- liga as duas em toda base que já tem as ferramentas da folha, e no mesmo agente
insert into public.ai_base_tools (base_id, tool_id, enabled)
select bt.base_id, n.id, true
from public.ai_base_tools bt
join public.ai_tools o on o.id = bt.tool_id and o.key = 'folha_ia_resumo'
join public.ai_tools n on n.key in ('folha_ia_historico', 'folha_ia_tributos')
where not exists (select 1 from public.ai_base_tools x where x.base_id = bt.base_id and x.tool_id = n.id);

insert into public.ai_agent_tools (agent_id, tool_id)
select a.agent_id, n.id
from public.ai_agent_tools a
join public.ai_tools o on o.id = a.tool_id and o.key = 'folha_ia_resumo'
join public.ai_tools n on n.key in ('folha_ia_historico', 'folha_ia_tributos')
where not exists (select 1 from public.ai_agent_tools x where x.agent_id = a.agent_id and x.tool_id = n.id);
