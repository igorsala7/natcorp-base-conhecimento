-- Folha com IA (20/12, QA): a NATI citou "LANC_OCO" (nome de tabela vindo da documentação) ao indicar onde corrigir.
-- Reforça nas ferramentas da folha: tela pelo nome do menu, nunca nome de tabela, campo ou código interno.
-- Reversão: supabase/reverts/20261220050000_folha_ia_sem_tabela.revert.sql
update public.ai_tools
   set system_prompt = system_prompt ||
       ' (10) Quem lê é analista de DP: cite telas só pelo nome do menu («Nome» (Caminho)); nunca escreva nome de ' ||
       'tabela, de campo ou código interno (ex.: LANC_OCO, OCORR_PAGTO, NOVO_SEM_HIST), mesmo que apareça na documentação.'
 where key like 'folha\_ia\_%' escape '\' and system_prompt not like '%(10) Quem lê é analista de DP%';
