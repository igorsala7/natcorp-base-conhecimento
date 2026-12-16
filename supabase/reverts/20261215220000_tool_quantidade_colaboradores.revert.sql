-- REVERTE 20261215220000_tool_quantidade_colaboradores.sql. Idempotente. NÃO APLICADA.
delete from public.ai_tool_priority_rules
 where winner_tool_id in (select id from public.ai_tools where key = 'consultar_quantidade_colaboradores')
    or loser_tool_id  in (select id from public.ai_tools where key = 'consultar_quantidade_colaboradores');
delete from public.ai_tool_base_embeddings where tool_id in (select id from public.ai_tools where key = 'consultar_quantidade_colaboradores');
delete from public.ai_tool_modules        where tool_id in (select id from public.ai_tools where key = 'consultar_quantidade_colaboradores');
delete from public.ai_agent_tools         where tool_id in (select id from public.ai_tools where key = 'consultar_quantidade_colaboradores');
delete from public.ai_base_tools          where tool_id in (select id from public.ai_tools where key = 'consultar_quantidade_colaboradores');
delete from public.ai_tools where key = 'consultar_quantidade_colaboradores';

update public.ai_tools
set description = rtrim(split_part(description, ' [contagem]', 1))
where key = 'informacoes_pessoais_funcionais_resumido' and description like '%[contagem]%';
