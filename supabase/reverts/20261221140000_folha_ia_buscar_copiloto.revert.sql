-- Reverte 20261221140000_folha_ia_buscar_copiloto.sql: tira a ferramenta folha_ia_buscar e a regra (9) do prompt.
delete from public.ai_agent_tools where tool_id in (select id from public.ai_tools where key = 'folha_ia_buscar');
delete from public.ai_base_tools where tool_id in (select id from public.ai_tools where key = 'folha_ia_buscar');
delete from public.ai_tools where key = 'folha_ia_buscar';
update public.ai_tools
   set system_prompt = substr(system_prompt, 1, strpos(system_prompt, ' (9) COPILOTO:') - 1)
 where key like 'folha\_ia\_%' escape '\'
   and strpos(system_prompt, ' (9) COPILOTO:') > 0;
update public.ai_tools
   set description = replace(description, ' Para FILTRAR (faixa de índice de risco, verba do mês, cargo, situação, movimento, pendência ou nome) e comparar o grupo com a empresa, use folha_ia_buscar.', '')
 where key = 'folha_ia_colaboradores';
