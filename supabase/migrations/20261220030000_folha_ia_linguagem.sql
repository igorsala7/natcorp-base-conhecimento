-- Folha com IA (20/12): a análise chega na linguagem do RH — telas como «Nome do menu» (Caminho > do > menu), sem tabela,
-- código interno ou app:página. As ferramentas que devolvem a análise passam a dizer à NATI como repetir isso.
-- Reversão: supabase/reverts/20261220030000_folha_ia_linguagem.revert.sql
update public.ai_tools
   set response_hint = 'Relate as hipóteses da maior para a menor, trocando H#/C# pelo nome do recorte das referências. ' ||
                       'As telas vêm como «Nome» (Caminho): cite exatamente assim, para a pessoa achar no menu. ' ||
                       'Nunca mostre ids de evidência (B.*, R#, P#, H#, C#, V#), nome de tabela, de campo ou código de tela.'
 where key = 'folha_ia_situacao';
update public.ai_tools
   set response_hint = 'Relate as hipóteses da maior para a menor, com o recorte pelo nome. ' ||
                       'As telas vêm como «Nome» (Caminho): cite exatamente assim, para a pessoa achar no menu. ' ||
                       'Nunca mostre ids de evidência (B.*, R#, P#, H#, C#, V#), nome de tabela, de campo ou código de tela.'
 where key = 'folha_ia_analise';
