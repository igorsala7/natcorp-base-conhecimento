-- SQL DA NATI em todas as bases (17/12/2026, decisão do Igor: "faça em todas, homologação e produção").
--
-- Lado Oracle aplicado no mesmo dia (natcorp-sistema/portal/oracle/ia/sql-livre, levantar_e_gerar.py):
--   homologação: C100, INCOR, LEADEC, REALFOOD, REDEFLEX, SAUDE (STEFANINI e NATCORP já tinham);
--   produção:    INCOR, NATCORP, REDEFLEX (APP), REALFOOD (CLOUD, Oracle 12.2), SAUDE (HC), LEADEC, STEFANINI.
-- Conferido em cada uma: nenhum objeto inválido no IA_<BASE> e contagem de ativos pelo PKG_IA_SQL com
-- o acesso de um usuário MASTER da própria base.
--
-- Aqui: liga sql_catalogo e consultar_sql nas bases do widget que ainda não tinham. Bases inativas
-- ficam prontas para quando forem ligadas. Idempotente.
-- Reversão: supabase/reverts/20261217200000_sql_nati_todas_as_bases.revert.sql
insert into public.ai_base_tools (base_id, tool_id, enabled)
select b.id, n.id, true
from public.ai_bases b
join public.ai_tools n on n.key in ('sql_catalogo', 'consultar_sql')
where b.base_code in ('c100-dev', 'incor-dev', 'leadec-dev', 'realfood-dev', 'redeflex-dev', 'saude-dev',
                      'incor', 'natcorp', 'redeflex', 'realfood', 'saude', 'leadec', 'stefanini')
  and not exists (select 1 from public.ai_base_tools x where x.base_id = b.id and x.tool_id = n.id);
