-- Desfaz 20261218120000_chamado_interno_nati.sql. O lado Oracle tem a própria reversão:
-- natcorp-sistema/portal/oracle/ia/chamado/<BASE>/90_reverter.sql
delete from public.ai_tool_modules where tool_id in (select id from public.ai_tools where key like 'chamado\_%' escape '\');
delete from public.ai_agent_tools where tool_id in (select id from public.ai_tools where key like 'chamado\_%' escape '\');
delete from public.ai_base_tools where tool_id in (select id from public.ai_tools where key like 'chamado\_%' escape '\');
delete from public.ai_tool_base_embeddings where tool_id in (select id from public.ai_tools where key like 'chamado\_%' escape '\');
delete from public.ai_tools where key like 'chamado\_%' escape '\';
