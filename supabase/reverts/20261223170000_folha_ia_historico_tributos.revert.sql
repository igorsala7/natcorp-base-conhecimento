delete from public.ai_agent_tools where tool_id in (select id from public.ai_tools where key in ('folha_ia_historico', 'folha_ia_tributos'));
delete from public.ai_base_tools where tool_id in (select id from public.ai_tools where key in ('folha_ia_historico', 'folha_ia_tributos'));
delete from public.ai_tools where key in ('folha_ia_historico', 'folha_ia_tributos');
update public.ai_tools
   set system_prompt = regexp_replace(system_prompt, ' \(11\) Para comparar meses.*$', '')
 where key like 'folha\_ia\_%' escape '\';
