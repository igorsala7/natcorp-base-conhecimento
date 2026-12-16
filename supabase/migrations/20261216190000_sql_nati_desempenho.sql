-- SQL DA NATI: desempenho (16/12/2026). Medido em homologação: SELECT filtrado por empresa/período
-- roda em 15–400 ms; o mesmo SELECT varrendo FERIAS inteira, sem filtro, levou 21–45 s (o filtro
-- de acesso roda por linha). O banco não corta a consulta sozinho; o limite prático é a espera do chat.
update public.ai_tools
set description = description || ' DESEMPENHO: SEMPRE filtre por empresa (COD_EMPRESA) e, em tabelas de histórico ' ||
  '(FERIAS, HISTORICO_CADASTRAL, HIST_FINANCEIRO, visões de BI), também pelo período. Resolva a empresa ANTES ' ||
  '(VW_EMPRESAS pelo nome) e use o código no SQL principal. Varredura sem filtro pode passar de 30 s e falhar.'
where key = 'consultar_sql' and description not like '%DESEMPENHO:%';
