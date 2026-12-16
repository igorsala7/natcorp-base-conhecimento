-- REGRA DE "ATIVOS" (decisão do Igor, 16/12/2026): "ativos" = ativos E afastados (SITUACAO < '90'),
-- com os AFASTADOS em destaque na resposta. No widget, "quantos ativos em Campina Grande" saiu uma vez
-- 3.432 (ativos + afastados) e outra 3.261 (só situação 01), e a IA gastou 4 SQLs testando as leituras.
-- Idempotente (marcador "[ativos]").
update public.ai_tools
set description = description || ' [ativos] REGRA DA EMPRESA: "ativos" = ativos E afastados (SITUACAO < ''90''). Responda o ' ||
  'total e, em destaque, quantos desses estão AFASTADOS (situação diferente de ''01''), ex.: "3.432 ativos, dos quais 171 afastados". ' ||
  'Só exclua os afastados se a pessoa pedir isso explicitamente.'
where key in ('consultar_sql', 'consultar_quantidade_colaboradores') and description not like '%[ativos]%';
