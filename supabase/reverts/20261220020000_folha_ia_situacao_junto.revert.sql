update public.ai_tools
   set search_terms = E'resultado da análise da folha\na análise ficou pronta\no que a IA concluiu'
 where key = 'folha_ia_situacao';
update public.ai_tools
   set response_hint = 'Diga que a IA da folha está analisando (até 1 minuto) e chame folha_ia_situacao com o número do pedido.'
 where key = 'folha_ia_pedir';
