update public.ai_base_tools bt set enabled = true
from public.ai_bases b, public.ai_tools t
where bt.base_id = b.id and bt.tool_id = t.id and t.key in ('ferias_criar', 'ferias_validar', 'ferias_opcoes')
  and b.base_code in ('incor', 'natcorp', 'redeflex', 'realfood', 'saude', 'leadec', 'stefanini');
delete from public.ai_base_tools bt using public.ai_bases b, public.ai_tools t
where bt.base_id = b.id and bt.tool_id = t.id and t.key like 'requisicao\_%' escape '\' and b.base_code in ('incor', 'natcorp', 'redeflex', 'realfood', 'saude', 'leadec', 'stefanini');
