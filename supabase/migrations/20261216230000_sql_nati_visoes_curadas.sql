-- SQL DA NATI: visões curadas (16/12/2026, pedido do Igor).
-- 21 visões IA_* no IA_<BASE> (natcorp-sistema/portal/oracle/ia/sql-livre/curadas): nomes em português,
-- rótulos das telas ativas dos portais 200/300 como comentário, regras resolvidas (situação, parcelas,
-- prazo de férias, trava de salário) e 6 PAINÉIS com os indicadores das páginas modernizadas.
-- O acesso é o mesmo: as visões leem só visões do IA_<BASE> já filtradas por quem pergunta.
-- Idempotente (marcador "[curadas]"). Reversão: supabase/reverts/20261216230000_sql_nati_visoes_curadas.revert.sql
update public.ai_tools
set description = replace(description, 'MAPA (colunas JÁ CONFIRMADAS',
  'VISÕES CURADAS — COMECE POR ELAS (nomes claros, regras já aplicadas, uma linha por pessoa/fato): ' ||
  'IA_COLABORADORES (pessoa: empresa, filial, cidade, centro de custo, cargo, situação e GRUPO_SITUACAO ATIVO/AFASTADO/TRANSFERIDO/DESLIGADO, admissão, desligamento, idade, sexo, PCD, salário com trava); ' ||
  'IA_FERIAS (por período aquisitivo: saldo, data limite, PRAZO VENCIDO/VENCE EM 60 DIAS); IA_FERIAS_PARCELAS (cada parcela: saída, retorno — use para "de férias no mês"); ' ||
  'IA_AFASTAMENTOS (cada afastamento: motivo, início, fim, dias, em andamento); IA_HISTORICO_SALARIAL; IA_DEPENDENTES; ' ||
  'IA_REQUISICOES (uma por requisição: tipo, status PENDENTE/APROVADA/REPROVADA, aprovador); IA_OCORRENCIAS_DISCIPLINARES; IA_CURSOS_REALIZADOS; ' ||
  'IA_ACIDENTES (classe TÍPICO/TRAJETO/DOENÇA/OCORRÊNCIA, CAT); IA_POSICOES (vagas e ocupantes); IA_BENEFICIOS. ' ||
  'PAINÉIS PRONTOS (indicadores das telas, para perguntas estratégicas): IA_PAINEL_QUADRO (ativos, afastados, gênero, PCD, idade, tempo de casa, admissões/desligamentos/transferências 12m, rotatividade), ' ||
  'IA_PAINEL_MOVIMENTACAO (admissões/desligamentos/transferências por mês), IA_PAINEL_AFASTAMENTOS (fora hoje por motivo), IA_PAINEL_FERIAS (vencidas, a vencer, de férias hoje), ' ||
  'IA_PAINEL_POSICOES (quadro aprovado × ocupado), IA_PAINEL_ACIDENTES (por mês, dias sem acidente). Colunas e regras de cada uma: sql_catalogo objeto=<nome> (os comentários explicam). ' ||
  'MAPA DAS TABELAS DE ORIGEM (use só se as visões curadas não tiverem o dado; colunas JÁ CONFIRMADAS')
    || ' [curadas]'
where key = 'consultar_sql' and description not like '%[curadas]%';
