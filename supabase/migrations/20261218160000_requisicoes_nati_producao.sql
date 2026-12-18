-- REQUISIÇÕES PELA NATI EM PRODUÇÃO (férias, abono, atestado) — ver 20261218150000_requisicoes_nati.sql.
-- APLICAR SÓ DEPOIS DO DEPLOY do widget com: campo "arquivo" no cartão (widget.js), /api/v1/acao tratando
-- {"ok":false,"erros":[...]} como falha e o anexo-acao.ts, e o run-log-sanitize mascarando cid/arquivo.
-- Oracle de produção já instalado em 18/12/2026 (PKG_IA_TELA + req_consultar/req_preparar/req_enviar nas 7 bases).
-- Idempotente. Reversão: supabase/reverts/20261218160000_requisicoes_nati_producao.revert.sql
insert into public.ai_base_tools (base_id, tool_id, enabled)
select b.id, n.id, true
from public.ai_bases b
join public.ai_tools n on n.key like 'requisicao\_%' escape '\'
where b.base_code in ('incor', 'natcorp', 'redeflex', 'realfood', 'saude', 'leadec', 'stefanini')
  and not exists (select 1 from public.ai_base_tools x where x.base_id = b.id and x.tool_id = n.id);

update public.ai_base_tools bt set enabled = false
from public.ai_bases b, public.ai_tools t
where bt.base_id = b.id and bt.tool_id = t.id and t.key in ('ferias_criar', 'ferias_validar', 'ferias_opcoes')
  and b.base_code in ('incor', 'natcorp', 'redeflex', 'realfood', 'saude', 'leadec', 'stefanini');
