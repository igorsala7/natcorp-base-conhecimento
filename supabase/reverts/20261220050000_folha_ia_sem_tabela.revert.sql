update public.ai_tools
   set system_prompt = regexp_replace(system_prompt, ' \(10\) Quem lê é analista de DP.*$', '')
 where key like 'folha\_ia\_%' escape '\';
