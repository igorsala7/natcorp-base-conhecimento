-- Desfaz 20261220010000_folha_ia_nati.sql. O lado Oracle tem a própria reversão:
-- natcorp-sistema/modernizacao-apex/banco/folha-ia/99_remover.sql (bloco NATI)
delete from public.ai_tool_modules where tool_id in (select id from public.ai_tools where key like 'folha\_ia\_%' escape '\');
delete from public.ai_agent_tools where tool_id in (select id from public.ai_tools where key like 'folha\_ia\_%' escape '\');
delete from public.ai_base_tools where tool_id in (select id from public.ai_tools where key like 'folha\_ia\_%' escape '\');
delete from public.ai_tool_base_embeddings where tool_id in (select id from public.ai_tools where key like 'folha\_ia\_%' escape '\');
delete from public.ai_tools where key like 'folha\_ia\_%' escape '\';
