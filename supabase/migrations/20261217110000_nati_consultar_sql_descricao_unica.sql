-- NATI: descrição ÚNICA e curta do consultar_sql (17/12/2026, revisão de arquitetura, P0 do arquiteto de agente).
--
-- A descrição tinha 9,4 mil caracteres em 5 camadas acrescentadas (16/12) e se contradizia:
--   * "PARC3 NÃO é usada" (tabela crua FERIAS) × IA_FERIAS listando PARC3_ (a 3ª parcela renomeada);
--   * turnover por IA_PAINEL_QUADRO (12 meses a partir de hoje) × IA_PAINEL_INDICADORES (janela da Home);
--   * "some as contagens e recalcule o %" × a trava do servidor que recusa número sem origem;
--   * mapa das tabelas CRUAS (FERIAS, HIST_FINANCEIRO, VW_INFORMACOES_FUNCIONAIS…) — o caminho que fugia da
--     trava de salário (agora bloqueado no PKG_IA_SQL).
-- Agora: uma hierarquia (painéis → visões IA_ → sql_catalogo), uma fonte por indicador (a da Home), totais
-- e % calculados NO SQL, e só objetos curados. Também tira o parâmetro `consulta` triplicado (a migração
-- 20261216210000 foi aplicada 3 vezes).
-- Idempotente. Reversão: supabase/reverts/20261217110000_nati_consultar_sql_descricao_unica.revert.sql

create table if not exists public._bkp_consultar_sql_20261217 as
select key, description, params from public.ai_tools where key = 'consultar_sql';
alter table public._bkp_consultar_sql_20261217 enable row level security;
revoke all on public._bkp_consultar_sql_20261217 from anon, authenticated;

-- params: um de cada nome (mantém o primeiro) e o `sql` sem falar em "mapa"
update public.ai_tools t
   set params = (
     select jsonb_agg(case when x.p->>'nome' = 'sql'
                           then x.p || '{"descricao":"SELECT Oracle seu (vazio quando usar `consulta`). Um único SELECT/WITH, só visões IA_ e de estrutura (VW_EMPRESAS, VW_FILIAIS, VW_CARGOS, VW_CENTRO_DE_CUSTO, SIT_FUNC), sem esquema, sem ; e sem comentários."}'::jsonb
                           else x.p end order by x.ord)
       from (select distinct on (e.p->>'nome') e.p, e.ord
               from jsonb_array_elements(t.params) with ordinality as e(p, ord)
              order by e.p->>'nome', e.ord) x)
 where t.key = 'consultar_sql';

update public.ai_tools
set description =
  'CONSULTA AO BANCO — Oracle, SOMENTE LEITURA; o banco aplica o acesso de QUEM PERGUNTA (operador: empresas liberadas; ' ||
  'gestor: o que o acesso dele permite, priorize a equipe; colaborador: só a si). USE PARA: período, lista filtrada, ' ||
  'cruzamento, histórico, indicadores. ONDE BUSCAR, nesta ordem: ' ||
  '(1) INDICADORES/KPIs (turnover, turnover voluntário, promoções, férias vencendo, posições ocupadas, treinamentos, tempo ' ||
  'de contratação, ações trabalhistas): IA_PAINEL_INDICADORES — uma linha por empresa, MESMAS fórmulas e janela da Home ' ||
  '(do 1º dia do mês de 12 meses atrás até hoje). É a ÚNICA fonte de turnover. ' ||
  '(2) PAINÉIS: IA_PAINEL_QUADRO (quadro: ativos, afastados, gênero, PCD, idade, tempo de casa), IA_PAINEL_MOVIMENTACAO ' ||
  '(admissões/desligamentos/transferências por MES), IA_PAINEL_FERIAS, IA_PAINEL_AFASTAMENTOS, IA_PAINEL_POSICOES, ' ||
  'IA_PAINEL_ACIDENTES, IA_PAINEL_TRABALHISTAS. ' ||
  '(3) DETALHE (uma linha por pessoa/fato): IA_COLABORADORES, IA_FERIAS (período aquisitivo, saldo, PRAZO), ' ||
  'IA_FERIAS_PARCELAS (cada parcela com SAIDA/RETORNO — use para "de férias no período"), IA_AFASTAMENTOS, ' ||
  'IA_HISTORICO_SALARIAL, IA_DEPENDENTES, IA_REQUISICOES, IA_OCORRENCIAS_DISCIPLINARES, IA_CURSOS_REALIZADOS, ' ||
  'IA_ACIDENTES, IA_POSICOES, IA_BENEFICIOS, IA_PROCESSOS_SELETIVOS. Estrutura: VW_EMPRESAS (COD, NOME), VW_FILIAIS, ' ||
  'VW_CARGOS, VW_CENTRO_DE_CUSTO, SIT_FUNC. COLUNAS JÁ CONFIRMADAS (não chame o catálogo para elas): ' ||
  'IA_PAINEL_INDICADORES(COD_EMPRESA, EMPRESA, PERIODO, QUADRO, ADMISSOES, DESLIGAMENTOS, PEDIDOS_DEMISSAO, TRANSFERENCIAS, ' ||
  'QUADRO_MEDIO, TURNOVER_PERC, TURNOVER_VOLUNTARIO_PERC, PROMOVIDOS, PROMOCOES_PERC, FERIAS_VENCIDAS, FERIAS_VENCENDO_90D, ' ||
  'POSICOES_ORCADAS, ORCADAS_OCUPADAS, POSICOES_OCUPADAS_PERC, TREINAMENTO_INSCRICOES, TREINAMENTO_CONCLUIDAS, ' ||
  'TEMPO_CONTRATACAO_DIAS, ACOES_TRABALHISTAS_12M, ACOES_TRABALHISTAS_ATIVAS); IA_COLABORADORES(COD_EMPRESA, EMPRESA, ' ||
  'MATRICULA, NOME, SITUACAO, GRUPO_SITUACAO, DT_ADMISSAO, DT_DESLIGAMENTO, COD_FILIAL, FILIAL, CENTRO_CUSTO, CARGO, ' ||
  'SEXO, IDADE, PCD, SALARIO); IA_PAINEL_MOVIMENTACAO(COD_EMPRESA, MES ''YYYY-MM'', ADMISSOES, DESLIGAMENTOS, ' ||
  'TRANSFERENCIAS). Outras colunas: sql_catalogo objeto=<nome>. ' ||
  'Tabelas de origem NÃO são liberadas (o banco recusa): use sempre as visões IA_. ' ||
  'REGRAS: pessoa = COD_EMPRESA + MATRICULA; "ativos" = SITUACAO < ''90'' (inclui afastados — informe quantos estão ' ||
  'afastados); 98 = transferência entre empresas, informe à parte; nome: UPPER(NOME) LIKE ''%JOAO%SILVA%''. ' ||
  'Filtre SEMPRE por empresa (código via VW_EMPRESAS) e por período. TOTAIS E PERCENTUAIS SEMPRE NO SQL (COUNT, SUM, ' ||
  'ROUND(100*a/NULLIF(b,0),1); grupo inteiro: some as contagens e calcule o % no próprio SELECT) — nunca some nem ' ||
  'calcule no texto. Absenteísmo e hora extra sem parâmetros da empresa: "não calculável", nunca 0%. ' ||
  'CONSULTAS PRONTAS (`consulta` = número; filtros da tela em `parametros`, ex. {"P25_EMPRESA":"27"}; nomes exatos: ' ||
  'sql_catalogo consultas=S): 1 Ponto (Marcações); 2 Req. Hora Extra; 3 Req. Abono; 4 Informações Funcionais; ' ||
  '5 Afastamentos; 6 Férias (Linha do Tempo); 7 Férias; 8 Headcount (Vagas); 9 Aniversariantes (Nascimento); ' ||
  '10 Aniversariantes (Empresa); 11 Req. Desligamento; 12 Req. Vaga; 13 Req. Férias; 19 Req. Alteração Funcional; ' ||
  '22 Linha do Tempo; 27 Acidente de Trabalho; 31 Benefícios; 38 Ocorrência Disciplinar; 39/40 Organograma; demais: ' ||
  'sql_catalogo consultas=S. ' ||
  'Erro do banco traz a posição: corrija e tente de novo (no máx. 2 vezes). Na resposta, diga o recorte (empresa, ' ||
  'período, situação). Fórmulas em texto simples, nunca LaTeX.'
where key = 'consultar_sql';
