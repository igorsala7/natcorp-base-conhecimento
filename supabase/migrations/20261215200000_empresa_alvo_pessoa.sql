-- EMPRESA DO ALVO PASSA A SER ESCOLHA DO MODELO (origem 'pessoa') — NÃO APLICADA.
--
-- QA de 15/12/2026 (stefanini-dev, 35 empresas): nas 12 ferramentas de consulta de
-- OUTRA pessoa, a empresa vinha da IDENTIDADE e só a matrícula do modelo. "Empresa
-- do usuário + matrícula do alvo" é a pessoa errada (Filipe 27/47 virou 1/47).
-- Plano: docs/qa/plano-correcoes-nati-2026-12-15.md, problema 1.
--
-- PRÉ-REQUISITO: o código com `ehPessoaEmpresa`/`alvoDaConsulta` (params.ts) e os
-- guards por PAR (guards.ts) precisa estar publicado ANTES. Com o código antigo, o
-- parâmetro apareceria ao modelo descrito como matrícula.
--
-- Idempotente: só toca o elemento de empresa que ainda está em 'identidade'.
-- Reversão: 20261215200000_empresa_alvo_pessoa.revert.sql (fora da pasta de
-- migrations, em supabase/reverts/).
--
-- Aplicar: npm run migrate:apply -- supabase/migrations/20261215200000_empresa_alvo_pessoa.sql
update public.ai_tools t
set params = (
  select jsonb_agg(
           case
             when p->>'nome' in ('empresa', 'cod_empresa')
              and p->>'origem' = 'identidade'
              and p->>'campoIdentidade' = 'cod_empresa'
             then p || jsonb_build_object('origem', 'pessoa')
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
  and t.guard = 'escopo_pessoa'
  and exists (
    select 1 from jsonb_array_elements(t.params) p
    where p->>'nome' in ('empresa', 'cod_empresa') and p->>'origem' = 'identidade' and p->>'campoIdentidade' = 'cod_empresa'
  );
