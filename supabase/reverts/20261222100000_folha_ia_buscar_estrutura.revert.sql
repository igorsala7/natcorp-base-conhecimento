-- Reverte 20261222100000: tira os três parâmetros de estrutura da folha_ia_buscar.
update public.ai_tools t
   set params = (select jsonb_agg(e) from jsonb_array_elements(t.params) e where e->>'nome' not in ('unidade_adm','atividade','unidade_negocio')),
       description = replace(t.description, 'filial, centro de custo, unidade administrativa, atividade, unidade de negócio, cargo,', 'filial, centro de custo, cargo,')
 where t.key = 'folha_ia_buscar';
