-- FERRAMENTA DE CONTAGEM AGREGADA (headcount) — NÃO APLICADA.
--
-- QA de 15/12/2026 (stefanini-dev), turnos 3 e 7: "quantos" usava
-- `informacoes_pessoais_funcionais_resumido` (lista de pessoas, 5–9 s, até 30 s) e o
-- modelo montava o "top cargos" sobre a AMOSTRA de 44 linhas. O ORDS ganhou em 15/12
-- (homologação E produção, 15 esquemas) `GET /chatbot/consultas/v1/headcount`:
--   - os MESMOS parâmetros e a MESMA regra de acesso da consulta de pessoas,
--     mais `agrupar` (lista por vírgula: empresa, filial, situacao,
--     situacao_detalhe, cargo, ccusto; vazio = só o total);
--   - resposta sem paginação, até 2 000 grupos ordenados pela quantidade, com
--     cod_/nome_ de cada dimensão e `quantidade`.
--   - Medido: empresa 20 por filial em 4,3 s (contra 9,3 s da lista de 4 395).
-- Plano: docs/qa/plano-correcoes-nati-2026-12-15.md, problemas 5 e 6.
--
-- Copia da ferramenta de pessoas: credencial, escopo por painel, bases, agentes e
-- módulos. Sem cache (a contagem muda e o cache é por argumento). Sem `p_nome` e
-- `p_matricula`: contar por nome/matrícula não é o uso — isso é a lista.
--
-- Idempotente. Reversão: supabase/reverts/20261215220000_tool_quantidade_colaboradores.revert.sql
-- Depois de aplicar: npm run embed:tools e npm run embed:tools:base (embedding nulo
-- = a ferramenta não entra no ranking semântico).

insert into public.ai_tools (
  key, name, description, method, path_template, auth_type, params, response_hint, active,
  body_mode, guard, cache_ttl, loop, endpoint_kind, external_url, credential_id, system_prompt,
  always_include, panel_scope, exclude_self, cache_scope, search_terms, prioridade,
  grupo_ambiguidade, descricao_usuario, selecionavel_no_chat, identity_mode, protegida_de_bloqueio
)
select
  'consultar_quantidade_colaboradores',
  'Quantidade de colaboradores (contagem e distribuição)',
  'CONTA colaboradores no servidor, sobre TODOS os registros: use para QUANTOS, TOTAL, HEADCOUNT, QUADRO e ' ||
  'DISTRIBUIÇÃO/DIVISÃO POR empresa, filial, situação, cargo ou centro de custo (ex.: "quantos ativos na filial 5", ' ||
  '"quantos por cargo", "headcount por centro de custo"). Prefira esta à lista de colaboradores sempre que a ' ||
  'pergunta for de NÚMERO — a lista devolve amostra e contar a amostra dá número errado. Os filtros são os mesmos ' ||
  'da lista de colaboradores. Situação: A = ativos e afastados (PADRÃO), D = desligados, T = todos (lento em base ' ||
  'grande: só se a pergunta pedir desligados junto). Não traz nomes: para QUEM são, use a lista.',
  t.method,
  '/chatbot/consultas/v1/headcount',
  t.auth_type,
  (select jsonb_agg(p order by ord) from jsonb_array_elements(t.params) with ordinality e(p, ord)
     where p->>'nome' not in ('p_nome', 'p_matricula'))
  || jsonb_build_array(jsonb_build_object(
       'nome', 'agrupar', 'tipo', 'string', 'local', 'query', 'origem', 'modelo', 'obrigatorio', false,
       'descricao', 'Dimensões da divisão, separadas por vírgula, só as que o usuário PEDIU: empresa, filial, situacao (ATIVO/AFASTADO/DESLIGADO/TRANSFERIDO), situacao_detalhe (código e descrição da situação), cargo, ccusto. Vazio = só o total. NÃO acrescente divisão que não foi pedida.')),
  'Responda com o número pedido. Só mostre divisão por categoria se o usuário pediu; a ordem vem pela quantidade.',
  true,
  t.body_mode, null, null, null, t.endpoint_kind, null, t.credential_id, coalesce(t.system_prompt, ''),
  false, t.panel_scope, false, t.cache_scope,
  E'quantos colaboradores\nquantos ativos\nquantas pessoas trabalham na empresa\nheadcount\nquadro de pessoal\ntotal de funcionários por filial\nquantos por cargo\ndistribuição por centro de custo\nquantos afastados por situação\nquantos desligados',
  t.prioridade, null, 'Conta quantos colaboradores há, no total ou divididos por empresa, filial, situação, cargo ou centro de custo.', true, t.identity_mode, false
from public.ai_tools t
where t.key = 'informacoes_pessoais_funcionais_resumido'
  and not exists (select 1 from public.ai_tools x where x.key = 'consultar_quantidade_colaboradores');

-- Mesmas bases (url e credencial de cada uma), agentes e módulos da ferramenta de pessoas.
insert into public.ai_base_tools (base_id, tool_id, enabled, base_url, credential_id, portais, perfis, empresas)
select b.base_id, n.id, b.enabled, b.base_url, b.credential_id, b.portais, b.perfis, b.empresas
from public.ai_base_tools b
join public.ai_tools o on o.id = b.tool_id and o.key = 'informacoes_pessoais_funcionais_resumido'
join public.ai_tools n on n.key = 'consultar_quantidade_colaboradores'
where not exists (select 1 from public.ai_base_tools x where x.base_id = b.base_id and x.tool_id = n.id);

insert into public.ai_agent_tools (agent_id, tool_id)
select a.agent_id, n.id
from public.ai_agent_tools a
join public.ai_tools o on o.id = a.tool_id and o.key = 'informacoes_pessoais_funcionais_resumido'
join public.ai_tools n on n.key = 'consultar_quantidade_colaboradores'
where not exists (select 1 from public.ai_agent_tools x where x.agent_id = a.agent_id and x.tool_id = n.id);

insert into public.ai_tool_modules (tool_id, modulo, submodulo)
select n.id, m.modulo, m.submodulo
from public.ai_tool_modules m
join public.ai_tools o on o.id = m.tool_id and o.key = 'informacoes_pessoais_funcionais_resumido'
join public.ai_tools n on n.key = 'consultar_quantidade_colaboradores'
where not exists (
  select 1 from public.ai_tool_modules x
  where x.tool_id = n.id and x.modulo = m.modulo and coalesce(x.submodulo, '') = coalesce(m.submodulo, ''));

-- A lista de pessoas passa a mandar a contagem para a ferramenta nova. Marcador: "[contagem]".
update public.ai_tools
set description = description || ' [contagem] Para QUANTOS/TOTAL/DISTRIBUIÇÃO POR, use consultar_quantidade_colaboradores (conta todos os registros no servidor).'
where key = 'informacoes_pessoais_funcionais_resumido' and description not like '%[contagem]%';
