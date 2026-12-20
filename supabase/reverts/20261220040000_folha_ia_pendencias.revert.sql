delete from public.ai_agent_tools where tool_id in (select id from public.ai_tools where key = 'folha_ia_pendencias');
delete from public.ai_base_tools where tool_id in (select id from public.ai_tools where key = 'folha_ia_pendencias');
delete from public.ai_tools where key = 'folha_ia_pendencias';
update public.ai_tools
   set system_prompt = regexp_replace(system_prompt, ' \(9\) Para "posso fechar\?".*$', '')
 where key like 'folha\_ia\_%' escape '\';
