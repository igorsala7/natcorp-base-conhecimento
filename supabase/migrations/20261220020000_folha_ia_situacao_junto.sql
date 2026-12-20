-- Folha com IA (20/12, QA na tela 9181:230): a NATI pediu a análise (folha_ia_pedir, pedido 21, pronto em 22 s),
-- mas encerrou o turno com "me avise para eu buscar"; no turno seguinte ("pode buscar a conclusão do pedido 21")
-- o top-K não trouxe folha_ia_situacao e ela respondeu que não tinha ferramenta.
-- (1) folha_ia_situacao passa a casar com as mesmas perguntas de causa que levam ao pedido, e com "pedido nº";
-- (2) o retorno de folha_ia_pedir manda buscar o resultado NO MESMO turno, sem devolver a vez à pessoa.
-- Reversão: supabase/reverts/20261220020000_folha_ia_situacao_junto.revert.sql
update public.ai_tools
   set search_terms = E'resultado da análise da folha\na análise ficou pronta\no que a IA concluiu\n' ||
                      E'buscar a conclusão do pedido\nresultado do pedido número\npedido de análise da folha\n' ||
                      E'conclusão detalhada da IA da folha\nandamento da análise da folha\n' ||
                      E'por que a folha caiu\npor que a folha subiu\nexplicar a variação da folha\nqual a causa da variação'
 where key = 'folha_ia_situacao';

update public.ai_tools
   set response_hint = 'Diga numa linha que a IA da folha está analisando e, NO MESMO TURNO, chame folha_ia_situacao ' ||
                       'com o número do pedido (ela espera até 10 s; repita até ficar pronto). Não termine pedindo à ' ||
                       'pessoa que avise: entregue a conclusão. Enquanto roda, pode adiantar o que folha_ia_resumo já mostra.'
 where key = 'folha_ia_pedir';
