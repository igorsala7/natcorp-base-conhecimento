-- Desfaz 20261217200000_sql_nati_todas_as_bases.sql (o piloto stefanini-dev/natcorp-dev fica).
delete from public.ai_base_tools x
using public.ai_bases b, public.ai_tools n
where x.base_id = b.id and x.tool_id = n.id
  and n.key in ('sql_catalogo', 'consultar_sql')
  and b.base_code in ('c100-dev', 'incor-dev', 'leadec-dev', 'realfood-dev', 'redeflex-dev', 'saude-dev',
                      'incor', 'natcorp', 'redeflex', 'realfood', 'saude', 'leadec', 'stefanini');
