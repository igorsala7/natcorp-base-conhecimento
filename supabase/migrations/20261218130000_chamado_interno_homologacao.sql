-- CHAMADO INTERNO PELA NATI — liga as ferramentas chamado_* nas bases (homologacao). Homologação: as 6 bases que faltavam (stefanini-dev e natcorp-dev já estão na 20261218120000).
-- O lado Oracle (PKG_IA_CHAMADO + endpoints) já está instalado em cada base (natcorp-sistema/portal/oracle/ia/chamado).
-- Idempotente. Reversão: supabase/reverts/20261218130000_chamado_interno_homologacao.revert.sql
insert into public.ai_base_tools (base_id, tool_id, enabled)
select b.id, n.id, true
from public.ai_bases b
join public.ai_tools n on n.key like 'chamado\_%' escape '\'
where b.base_code in ('c100-dev', 'incor-dev', 'leadec-dev', 'realfood-dev', 'redeflex-dev', 'saude-dev')
  and not exists (select 1 from public.ai_base_tools x where x.base_id = b.id and x.tool_id = n.id);
