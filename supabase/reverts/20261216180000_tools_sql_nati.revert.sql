-- Desfaz 20261216180000_tools_sql_nati.sql (as ferramentas do SQL da NATI).
-- O lado Oracle tem a própria reversão: natcorp-sistema/portal/oracle/ia/sql-livre/<BASE>/90_reverter.sql
delete from public.ai_tool_modules where tool_id in (select id from public.ai_tools where key in ('sql_catalogo', 'consultar_sql'));
delete from public.ai_agent_tools where tool_id in (select id from public.ai_tools where key in ('sql_catalogo', 'consultar_sql'));
delete from public.ai_base_tools where tool_id in (select id from public.ai_tools where key in ('sql_catalogo', 'consultar_sql'));
delete from public.ai_tool_base_embeddings where tool_id in (select id from public.ai_tools where key in ('sql_catalogo', 'consultar_sql'));
delete from public.ai_tools where key in ('sql_catalogo', 'consultar_sql');
