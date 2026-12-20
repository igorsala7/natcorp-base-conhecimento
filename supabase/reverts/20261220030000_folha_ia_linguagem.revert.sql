update public.ai_tools set response_hint = 'Relate as hipóteses da maior para a menor, trocando H#/C# pelo nome do recorte das referências.'
 where key = 'folha_ia_situacao';
update public.ai_tools set response_hint = 'Relate as hipóteses da maior para a menor, com o recorte pelo nome.'
 where key = 'folha_ia_analise';
