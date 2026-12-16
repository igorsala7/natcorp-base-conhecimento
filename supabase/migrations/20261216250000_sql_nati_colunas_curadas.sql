-- Colunas das visões curadas na descrição + regras de uso (16/12/2026, bateria do widget 21h28):
--  - "férias vencidas na W3haus": 9 chamadas porque a IA escreveu SALDO (é SALDO_DIAS) e DT_SAIDA (é SAIDA);
--  - "de férias em dezembro": 19 em vez de 18 — contou um desligado (falta o padrão SITUACAO < '90');
--  - "desligados da Cyber em 2026": 144 pela ferramenta de contagem, que não separa a transferência (98);
--    o painel IA_PAINEL_MOVIMENTACAO dá 134 + 14 transferências (regra decidida em 16/12).
-- Idempotente (marcador "[colunas-curadas]"). Reversão: tirar o bloco pelo marcador.
update public.ai_tools
set description = description || ' [colunas-curadas] COLUNAS das visões mais usadas (nomes exatos): ' ||
  'IA_COLABORADORES(COD_EMPRESA, EMPRESA, MATRICULA, NOME, SITUACAO, NOME_SITUACAO, GRUPO_SITUACAO, DT_SITUACAO, DT_ADMISSAO, DT_DESLIGAMENTO, TEMPO_CASA_ANOS, COD_FILIAL, FILIAL, CIDADE, UF, COD_CCUSTO, CENTRO_CUSTO, UNIDADE_ADM, CARGO, FUNCAO, VINCULO, SEXO, DT_NASC, IDADE, ESCOLARIDADE, PCD, SALARIO); ' ||
  'IA_FERIAS(COD_EMPRESA, MATRICULA, NOME, CENTRO_CUSTO, SITUACAO, PERIODO_INICIO, PERIODO_FIM, SITUACAO_PERIODO, SALDO_DIAS, DT_LIMITE_INICIO, PRAZO, DE_FERIAS_HOJE, PARC1_SAIDA, PARC1_RETORNO, PARC1_DIAS, PARC2_..., PARC3_...); ' ||
  'IA_FERIAS_PARCELAS(COD_EMPRESA, MATRICULA, NOME, CENTRO_CUSTO, SITUACAO, PARCELA, SAIDA, RETORNO, DIAS, DIAS_VENDIDOS, STATUS_PARCELA); ' ||
  'IA_AFASTAMENTOS(COD_EMPRESA, MATRICULA, NOME, CENTRO_CUSTO, MOTIVO, DT_INICIO, DT_FIM, DIAS, EM_ANDAMENTO, DT_RETORNO_PREVISTA); ' ||
  'IA_REQUISICOES(TIPO_REQ, TIPO, COD_EMPRESA, COD_REQUISICAO, MATRICULA, COLABORADOR, DT_SOLICITACAO, STATUS, AGUARDANDO_APROVADOR); ' ||
  'IA_PAINEL_QUADRO(COD_EMPRESA, COD_FILIAL, COD_CCUSTO, CENTRO_CUSTO, ATIVOS, TRABALHANDO, AFASTADOS, MULHERES, HOMENS, PCD, IDADE_MEDIA, TEMPO_CASA_MEDIO_ANOS, ADMISSOES_12M, DESLIGAMENTOS_12M, TRANSFERENCIAS_12M, FOLHA_SALARIOS); ' ||
  'IA_PAINEL_MOVIMENTACAO(COD_EMPRESA, MES ''YYYY-MM'', ADMISSOES, DESLIGAMENTOS, TRANSFERENCIAS). ' ||
  'REGRAS: (1) Em visões de pessoa, filtre SITUACAO < ''90'' (ativos e afastados) salvo se perguntarem por desligados. ' ||
  '(2) DESLIGADOS/ADMITIDOS num período: IA_PAINEL_MOVIMENTACAO (SUM por MES) — responda os desligamentos e cite À PARTE as transferências entre empresas (98). ' ||
  '(3) ROTATIVIDADE/TURNOVER: some IA_PAINEL_QUADRO da empresa e aplique a fórmula do comentário da visão (sql_catalogo objeto=IA_PAINEL_QUADRO).'
where key = 'consultar_sql' and description not like '%[colunas-curadas]%';

update public.ai_tools
set description = description || ' [desligados] Para DESLIGADOS ou ADMITIDOS num período, e para ROTATIVIDADE, use consultar_sql (IA_PAINEL_MOVIMENTACAO / IA_PAINEL_QUADRO), que separa a transferência entre empresas.'
where key = 'consultar_quantidade_colaboradores' and description not like '%[desligados]%';
