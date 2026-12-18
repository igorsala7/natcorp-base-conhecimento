-- CHAMADO INTERNO PELA NATI — liga as ferramentas chamado_* nas bases (producao). Produção. APLICAR SÓ DEPOIS DO DEPLOY do widget com: a resposta depois do "sim" (route.ts, soRedigir na recusa por contexto fraco), /api/v1/chamados/novidades e o aviso no widget.js.
-- O lado Oracle (PKG_IA_CHAMADO + endpoints) já está instalado em cada base (natcorp-sistema/portal/oracle/ia/chamado).
-- Idempotente. Reversão: supabase/reverts/20261218140000_chamado_interno_producao.revert.sql
insert into public.ai_base_tools (base_id, tool_id, enabled)
select b.id, n.id, true
from public.ai_bases b
join public.ai_tools n on n.key like 'chamado\_%' escape '\'
where b.base_code in ('incor', 'natcorp', 'redeflex', 'realfood', 'saude', 'leadec', 'stefanini')
  and not exists (select 1 from public.ai_base_tools x where x.base_id = b.id and x.tool_id = n.id);
