-- Reverte 20261221120000_folha_ia_realfood_dev.sql: tira as ferramentas folha_ia_* da base realfood-dev.
delete from public.ai_base_tools
 where tool_id in (select id from public.ai_tools where key like 'folha\_ia\_%' escape '\')
   and base_id in (select id from public.ai_bases where base_code = 'realfood-dev');
