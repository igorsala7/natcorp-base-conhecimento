-- INDICADORES DA HOME NA NATI (16/12/2026, QA de diretor de RH sobre a página 1 Home).
--
-- A bateria mostrou a NATI respondendo KPIs com janela e base diferentes das da Home (turnover desde
-- 16/12/2025 em vez de 01/12/2025; promoção contando desligado), recorrendo ao BI sem período para
-- treinamentos (25/25 = 100% quando a Home mostra 0 inscrições) e dando "0,00%" de absenteísmo numa
-- empresa sem parametrização. As visões novas do IA_<BASE> (natcorp-sistema, curadas.sql.tpl) trazem as
-- fórmulas da Home prontas; aqui a descrição aponta para elas.
-- Idempotente (marcador "[indicadores-home]"). Reversão: supabase/reverts/20261216270000_nati_indicadores_home.revert.sql
update public.ai_tools
set description = description || ' [indicadores-home] INDICADORES/KPIs (turnover, turnover voluntário, promoções, ' ||
  'férias vencendo, posições ocupadas, treinamentos concluídos, tempo de contratação, ações trabalhistas): use PRIMEIRO ' ||
  'IA_PAINEL_INDICADORES(COD_EMPRESA, EMPRESA, PERIODO, QUADRO, AFASTADOS, ADMISSOES, DESLIGAMENTOS, PEDIDOS_DEMISSAO, ' ||
  'TRANSFERENCIAS, QUADRO_MEDIO, TURNOVER_PERC, TURNOVER_VOLUNTARIO_PERC, PROMOVIDOS, PROMOCOES_PERC, FERIAS_VENCIDAS, ' ||
  'FERIAS_VENCENDO_90D, FERIAS_VENCENDO_PERC, POSICOES_ORCADAS, ORCADAS_OCUPADAS, POSICOES_OCUPADAS_PERC, ' ||
  'TREINAMENTO_INSCRICOES, TREINAMENTO_CONCLUIDAS, TREINAMENTO_CONCLUSAO_PERC, PROCESSOS_FECHADOS, TEMPO_CONTRATACAO_DIAS, ' ||
  'ACOES_TRABALHISTAS_12M, ACOES_TRABALHISTAS_ATIVAS, ACOES_TRABALHISTAS_PERC) — uma linha por empresa, MESMAS fórmulas e ' ||
  'janela da Home, então o número bate com a tela. Grupo inteiro: SOME as contagens e recalcule o % (nunca some %). ' ||
  'Detalhe: IA_PROCESSOS_SELETIVOS(COD_PROCESSO, COD_EMPRESA, EMPRESA, COD_FILIAL, CARGO, CENTRO_CUSTO, STATUS, ' ||
  'DT_SOLICITACAO, DT_APROVACAO, DT_FECHAMENTO, DIAS_PARA_FECHAR); IA_PAINEL_TRABALHISTAS(COD_EMPRESA, EMPRESA, ' ||
  'COD_FILIAL, RECEBIDAS_12M, ATIVAS, ULTIMA_RECEBIDA — só totais, só operador); IA_PAINEL_POSICOES também tem ' ||
  'POSICOES_ORCADAS, ORCADAS_OCUPADAS, PERC_ORCADAS_OCUPADAS; IA_CURSOS_REALIZADOS tem CONCLUIDO (S/N) e DT_FIM_TURMA. ' ||
  'REGRAS: (a) "últimos 12 meses" = do 1º dia do mês de 12 meses atrás até hoje (ADD_MONTHS(TRUNC(SYSDATE,''MM''),-12)), ' ||
  'a janela da Home — diga o período. (b) Promoções: só pessoas que continuam ativas. (c) ABSENTEÍSMO e HORA EXTRA ' ||
  'dependem da parametrização de ocorrências da empresa (Indicadores > parâmetros): sem ela, responda que o indicador ' ||
  'não é calculável e o motivo — nunca 0%. (d) Treinamentos: só IA_PAINEL_INDICADORES ou IA_CURSOS_REALIZADOS com ' ||
  'DT_FIM_TURMA no período; não use o BI nem a consulta pronta 15 (lenta). (e) Fórmulas em texto simples ' ||
  '("195 ÷ 211,5 × 100"), NUNCA LaTeX ($, \frac, \left): o chat não renderiza.'
where key = 'consultar_sql' and description not like '%[indicadores-home]%';
