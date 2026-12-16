-- SQL DA NATI: menos passos (16/12/2026, pedido do Igor: itens 1, 2 e 3).
--
-- Medido no widget (stefanini-dev, Gemini 3.8 Flash): SQL com mediana de 30 s e 116 mil tokens; o banco
-- responde em 0,05–0,4 s — o resto é passo do modelo (5–10 s e 25–45 mil tokens cada). Cortes:
--   1. MAPA: objetos e colunas principais JÁ CONFIRMADOS na descrição → sql_catalogo só para o resto.
--   2. ROTEAMENTO: contagem simples fica na contagem (API, barata e certa); período, lista filtrada,
--      cruzamento e telas do sistema vão para o SQL.
--   (Correção 16/12 20h30: o mapa dizia "PARC1/2/4" e a IA leu 1/2/3 — férias de dezembro na W3haus saiu
--    16 em vez de 18. A 3ª parcela do sistema fica em PARC4; agora está escrito por extenso.)
--   3. CONSULTA PRONTA PELO NÚMERO: `consulta` executa o SQL da tela no próprio banco (IA_<BASE>.PKG_IA_SQL,
--      mesma validação, mesmos binds de identidade, mesmas visões com acesso). A IA não pede nem reenvia
--      o SQL (2 a 29 mil caracteres).
-- O acesso do usuário NÃO muda: tudo segue por IA_<BASE> (visões com F_ACESSO/visões de segurança),
-- SETA_USER + SETA_PAINEL com a identidade do servidor, READ ONLY.
--
-- Reversão: supabase/reverts/20261216210000_sql_nati_menos_passos.revert.sql (volta as descrições e params anteriores).

create table if not exists public._bkp_tools_sql_20261216 as
select key, description, params from public.ai_tools where key in ('sql_catalogo', 'consultar_sql', 'consultar_quantidade_colaboradores');
-- Backup só para a reversão: fora da API de dados.
alter table public._bkp_tools_sql_20261216 enable row level security;
revoke all on public._bkp_tools_sql_20261216 from anon, authenticated;

update public.ai_tools
set params = (
      select jsonb_agg(case when p->>'nome' = 'sql' then p || '{"obrigatorio":false,"descricao":"SELECT Oracle escrito por você (vazio quando usar `consulta`). Um único SELECT/WITH, só objetos do mapa ou do sql_catalogo, sem esquema, sem ; e sem comentários."}'::jsonb else p end)
      from jsonb_array_elements(params) p
    ) || '[{"nome":"consulta","tipo":"number","local":"body","origem":"modelo","obrigatorio":false,
            "descricao":"Número de uma CONSULTA PRONTA (lista na descrição). O banco executa o SQL da tela; você não envia `sql`."}]'::jsonb,
    description =
  'CONSULTA AO BANCO — Oracle, SOMENTE LEITURA, com o acesso de QUEM PERGUNTA aplicado pelo banco (operador vê o que o perfil ' ||
  'permite; gestor, a equipe; colaborador, só a si). QUANDO USAR: período, lista filtrada, cruzamento, histórico e as telas do ' ||
  'sistema (férias no mês, aniversariantes, admitidos/desligados por período, afastamentos, requisições, benefícios, cursos). ' ||
  'Para TOTAL/CONTAGEM simples de colaboradores (quantos, por filial/cargo/situação), prefira consultar_quantidade_colaboradores: ' ||
  'é mais barata e conta no servidor. ' ||
  'DOIS MODOS: (a) `consulta` = número de uma CONSULTA PRONTA, com os filtros da tela em `parametros` (nomes P<página>_<CAMPO>, ' ||
  'ex.: {"P25_EMPRESA":"27","P25_DATA_INI":"01/01/2026","P25_DATA_FIM":"31/12/2026"}; filtro não informado = sem filtro; datas ' ||
  'DD/MM/AAAA; nomes exatos dos filtros: sql_catalogo consultas=S). (b) `sql` = um SELECT seu. ' ||
  'CONSULTAS PRONTAS: 1=Ponto (Marcações); 2=Ponto (Req. Hora Extra); 3=Ponto (Req. Abono); 4=Informações Funcionais; ' ||
  '5=Afastamentos; 6=Férias (Linha do Tempo); 7=Férias; 8=Headcount (Vagas); 9=Aniversariantes (Nascimento); ' ||
  '10=Aniversariantes (Empresa); 11=Req. Desligamento; 12=Req. Vaga; 13=Req. Férias; 14=Listograma; 15=Cursos Realizados; ' ||
  '16=Cursos Exigidos; 17=Cursos Exigidos e Não Realizados; 18=Cursos Disponíveis; 19=Req. Alteração Funcional; ' ||
  '20=Req. Participante de Treinamento; 21=Req. Criação de Curso; 22=Linha do Tempo; 23=Indicação de Curso; 24=Req. Dependente; ' ||
  '25=Req. Alteração de Endereço; 26=Req. Alteração Cadastral; 27=Acidente de Trabalho; 28=Req. Alteração de Vaga; ' ||
  '29=Benefícios (Dependentes); 30=Benefícios (Anterior); 31=Benefícios; 32=Req. Benefícios; 33=Req. Benefícios (Candidatos); ' ||
  '34=Req. Beneficiária; 35=Candidatos Internos; 36=Candidatos Externos; 37=Efetivação de Alteração; 38=Ocorrência Disciplinar; ' ||
  '39=Organograma (Colaborador); 40=Organograma (Centro de Custo). ' ||
  'MAPA (colunas JÁ CONFIRMADAS — não chame sql_catalogo para elas): ' ||
  'VW_INFORMACOES_FUNCIONAIS (COD_EMPRESA, MATRICULA, SITUACAO, DT_SITUACAO, DT_ADMISSAO, FILIAL, COD_CCUSTO, CARGO, FUNCAO, ' ||
  'SALARIO, UNIDADE_ADM, VINCULO); VW_INF_PESSOAIS (COD_EMPRESA, MATRICULA, NOME, NOME_SOCIAL, DT_NASC, SEXO); VW_EMPRESAS ' ||
  '(COD, NOME, NOME_ABREV, SIGLA); VW_FILIAIS (COD_EMPRESA, COD_FILIAL, NOME_FILIAL, CIDADE, UF); VW_CARGOS (COD, NOME); ' ||
  'VW_CENTRO_DE_CUSTO (COD_EMPRESA, COD, NOME); SIT_FUNC (COD, NOME); FERIAS (COD_EMPRESA, MATRICULA, DT_INIC_PER_FERIAS, ' ||
  'DT_FIM_PER_FERIAS, IND_SITUACAO_PERIODO, SALDO; as TRÊS parcelas de gozo do sistema ficam em PARC1, PARC2 e PARC4 — ' ||
  'DT_SAIDA_PARC1/DT_RETORNO_PARC1/NUM_DIAS_PARC1, DT_SAIDA_PARC2/DT_RETORNO_PARC2/NUM_DIAS_PARC2 e DT_SAIDA_PARC4/' ||
  'DT_RETORNO_PARC4/NUM_DIAS_PARC4; a coluna PARC3 NÃO é usada (consultá-la perde gente)); ' ||
  'HISTORICO_CADASTRAL (COD_EMPRESA, MATRICULA, COD_FATO, VALOR_FATO, DT_VIGENCIA, DT_VIGENCIA_FIM); FATO (COD, DESCRICAO); ' ||
  'HIST_FINANCEIRO (COD_EMPRESA, MATRICULA, DATA_REF, COD_OCORR, DC_OCORR, VALOR). Para OUTRO objeto ou coluna: sql_catalogo. ' ||
  'REGRAS: pessoa = COD_EMPRESA + MATRICULA; nome: UPPER(P.NOME) LIKE ''%JOAO%SILVA%''; SITUACAO é texto: < ''90'' ativo ou ' ||
  'afastado, >= ''90'' desligado (98 = transferência entre empresas); filial liga por COD_EMPRESA + FILIAL; "de férias no mês" = ' ||
  'alguma parcela com saída <= fim do mês E retorno >= início; IND_SITUACAO_PERIODO: P pendente, G gozado, C cancelado, ' ||
  'Q quitado, R parcial. Para QUANTOS/SOMA use COUNT/SUM no SQL (até 500 linhas por resposta). DESEMPENHO: filtre SEMPRE por ' ||
  'empresa (resolva o código pelo nome em VW_EMPRESAS, ou já use o código que veio) e por período nas tabelas de histórico. ' ||
  'Datas: DATE ''2026-12-01'', TRUNC, ADD_MONTHS, TO_CHAR(data,''MM''). Erro do banco traz a posição: corrija e tente de novo ' ||
  '(no máximo 2 vezes). Na resposta, diga o recorte usado (empresa, período, situação).'
where key = 'consultar_sql';

update public.ai_tools
set description =
  'CATÁLOGO DO SQL: só quando o objeto ou a coluna NÃO está no mapa de consultar_sql. Com `objeto`, devolve as colunas e o ' ||
  'significado de cada uma; sem nada, a lista de objetos liberados. consultas=S lista as consultas prontas com os NOMES ' ||
  'EXATOS dos filtros de cada tela; consulta=<id> devolve o SQL da tela (só se precisar adaptá-lo — para executar como ' ||
  'está, use consultar_sql com `consulta`). Chame também quando o banco responder "invalid identifier".'
where key = 'sql_catalogo';

update public.ai_tools
set description = description || ' [roteamento] Para LISTA com período, cruzamento ou tela do sistema, use consultar_sql (quando existir na base).'
where key = 'consultar_quantidade_colaboradores' and description not like '%[roteamento]%';
