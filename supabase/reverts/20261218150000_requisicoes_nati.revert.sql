-- Reverte 20261218150000_requisicoes_nati.sql: tira as ferramentas novas e devolve as antigas de férias na homologação.
update public.ai_base_tools bt set enabled = true
from public.ai_bases b, public.ai_tools t
where bt.base_id = b.id and bt.tool_id = t.id and t.key in ('ferias_criar', 'ferias_validar', 'ferias_opcoes')
  and b.base_code in ('stefanini-dev', 'natcorp-dev', 'c100-dev', 'incor-dev', 'leadec-dev', 'realfood-dev', 'redeflex-dev', 'saude-dev');
delete from public.ai_agent_tools where tool_id in (select id from public.ai_tools where key like 'requisicao\_%' escape '\');
delete from public.ai_base_tools where tool_id in (select id from public.ai_tools where key like 'requisicao\_%' escape '\');
delete from public.ai_tools where key like 'requisicao\_%' escape '\';
