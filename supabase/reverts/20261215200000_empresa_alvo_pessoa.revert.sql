-- REVERTE 20261215200000_empresa_alvo_pessoa.sql: a empresa volta à IDENTIDADE.
-- Idempotente. NÃO APLICADA.
update public.ai_tools t
set params = (
  select jsonb_agg(
           case
             when p->>'nome' in ('empresa', 'cod_empresa')
              and p->>'origem' = 'pessoa'
              and p->>'campoIdentidade' = 'cod_empresa'
             then p || jsonb_build_object('origem', 'identidade')
             else p
           end
           order by ord)
  from jsonb_array_elements(t.params) with ordinality as e(p, ord)
)
where t.key in (
  'consultar_ferias', 'consultar_beneficios', 'historico_financeiro', 'historico_financeiro_meses',
  'linha_tempo', 'linha_tempo_fato', 'relatorio_aviso_ferias', 'relatorio_aviso_ferias_meses',
  'relatorio_recibo_pagamento', 'relatorio_informe_rendimentos', 'relatorio_espelho_ponto', 'consultar_feedback'
)
  and exists (
    select 1 from jsonb_array_elements(t.params) p
    where p->>'nome' in ('empresa', 'cod_empresa') and p->>'origem' = 'pessoa' and p->>'campoIdentidade' = 'cod_empresa'
  );
