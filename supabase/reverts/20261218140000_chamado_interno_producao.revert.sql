-- Desfaz 20261218140000_chamado_interno_producao.sql (desliga as ferramentas chamado_* nessas bases).
delete from public.ai_base_tools
 where tool_id in (select id from public.ai_tools where key like 'chamado\_%' escape '\')
   and base_id in (select id from public.ai_bases where base_code in ('incor', 'natcorp', 'redeflex', 'realfood', 'saude', 'leadec', 'stefanini'));
