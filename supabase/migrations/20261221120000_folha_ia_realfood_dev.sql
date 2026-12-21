-- FOLHA PRONTA NA REALFOOD DE HOMOLOGAÇÃO (21/12/2026). O esquema REALFOOD foi restaurado na homologação em 20/12
-- e recebeu o projeto inteiro (folha-ia 01 a 17, página 230 no app 918105, arquivos no workspace REALFOOD).
-- Aqui: as 8 ferramentas folha_ia_* (globais) passam a valer também na base realfood-dev.
-- Idempotente. Reversão: supabase/reverts/20261221120000_folha_ia_realfood_dev.revert.sql
-- Depois de aplicar: npm run embed:tools:base -- realfood-dev

insert into public.ai_base_tools (base_id, tool_id, enabled)
select b.id, n.id, true
from public.ai_bases b
join public.ai_tools n on n.key like 'folha\_ia\_%' escape '\'
where b.base_code = 'realfood-dev'
  and not exists (select 1 from public.ai_base_tools x where x.base_id = b.id and x.tool_id = n.id);
