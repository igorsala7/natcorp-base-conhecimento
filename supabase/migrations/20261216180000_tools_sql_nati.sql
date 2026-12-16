-- SQL DA NATI — piloto (16/12/2026, decisão do Igor): a IA escreve um SELECT e o banco roda com o
-- acesso de QUEM PERGUNTA. Só nas bases de HOMOLOGAÇÃO stefanini-dev e natcorp-dev.
--
-- Do lado Oracle (natcorp-sistema/portal/oracle/ia/sql-livre): esquema IA_<BASE> só com SELECT nas
-- visões liberadas; PKG_IA_SQL valida o texto, marca painel/usuário como o APEX (SETA_PAINEL +
-- SETA_USER_MEM) e executa dentro de SET TRANSACTION READ ONLY; limite de 500 linhas; log em
-- IA_<BASE>.IA_SQL_LOG. Endpoints no módulo chatbot da API_<BASE> (OAuth + key, como os demais).
--
-- Medido antes de ligar (homologação, operador de teste): ativos da empresa 27 = 178 (gabarito);
-- o mesmo usuário no painel do colaborador = 0; aniversariantes de dezembro na W3haus = 10
-- (gabarito); de férias em dezembro na W3haus = 18 (gabarito). As duas últimas a NATI não
-- conseguia responder com as ferramentas prontas.
--
-- Idempotente. Reversão: supabase/reverts/20261216180000_tools_sql_nati.revert.sql
-- Depois de aplicar: npm run embed:tools e npm run embed:tools:base.

insert into public.ai_tools (
  key, name, description, method, path_template, auth_type, params, response_hint, active,
  body_mode, guard, cache_ttl, loop, endpoint_kind, external_url, credential_id, system_prompt,
  always_include, panel_scope, exclude_self, cache_scope, search_terms, prioridade,
  grupo_ambiguidade, descricao_usuario, selecionavel_no_chat, identity_mode, protegida_de_bloqueio
)
select v.key, v.name, v.description, v.method, v.path_template, t.auth_type, v.params::jsonb, v.response_hint, true,
       null, null, null, null, t.endpoint_kind, null, t.credential_id, coalesce(t.system_prompt, ''),
       false, t.panel_scope, false, t.cache_scope, v.search_terms, t.prioridade,
       null, v.descricao_usuario, true, t.identity_mode, false
from public.ai_tools t
cross join (values
  ('sql_catalogo',
   'Catálogo do SQL (objetos e colunas liberados)',
   'MAPA DO SQL: lista os objetos que consultar_sql pode ler (descrição e regra de acesso de cada um). Com ' ||
   '`objeto`, devolve as COLUNAS daquele objeto, o tipo e o significado de cada uma. Chame ANTES de escrever um SQL ' ||
   'sobre um objeto cujas colunas você não confirmou neste turno, e sempre que o banco responder "invalid identifier".',
   'GET', '/chatbot/consultas/v1/sql_catalogo',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"objeto","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,
      "descricao":"Nome do objeto (ex.: FERIAS, VW_INF_PESSOAIS) para ver as colunas. Vazio = lista de objetos."}]',
   'Use os nomes exatamente como vieram. Não mostre o catálogo ao usuário: ele é para você escrever o SQL.',
   E'colunas da tabela\nquais tabelas posso consultar\nestrutura do banco',
   'Mostra as tabelas e colunas que a IA pode consultar com SQL.'),
  ('consultar_sql',
   'Consulta com SQL (somente leitura, com o acesso do usuário)',
   'CONSULTA COM SQL — Oracle, SOMENTE LEITURA, com o acesso de QUEM PERGUNTA aplicado pelo banco (operador vê o ' ||
   'que o perfil permite; gestor, a equipe; colaborador, só a si). Use quando as ferramentas prontas não cobrem a ' ||
   'pergunta ou só devolvem amostra: férias num período para a empresa toda, aniversariantes, admissões e ' ||
   'desligamentos por período, turnover, afastamentos, histórico, cruzamentos e contagens sobre TODOS os registros. ' ||
   'Use só nomes do catálogo (sql_catalogo), sem esquema. REGRAS: um único SELECT (ou WITH), sem ";" e sem ' ||
   'comentários; até 500 linhas por resposta — para QUANTOS/SOMA use COUNT/SUM no próprio SQL, nunca conte as ' ||
   'linhas devolvidas. CHAVES: pessoa = COD_EMPRESA + MATRICULA (a mesma matrícula existe em empresas diferentes). ' ||
   'Nome da pessoa: VW_INF_PESSOAIS.NOME (busca: UPPER(NOME) LIKE ''%JOAO%SILVA%''); nascimento: VW_INF_PESSOAIS.DT_NASC. ' ||
   'Cadastro funcional: VW_INFORMACOES_FUNCIONAIS (SITUACAO, DT_SITUACAO, DT_ADMISSAO, FILIAL, COD_CCUSTO, CARGO, ' ||
   'FUNCAO, SALARIO); SITUACAO é texto: < ''90'' = ativo ou afastado, >= ''90'' = desligado; nome da situação em ' ||
   'SIT_FUNC (COD, NOME). Empresa pelo nome: VW_EMPRESAS (COD, NOME, NOME_ABREV, SIGLA). Filial e cidade: ' ||
   'VW_FILIAIS (COD_EMPRESA, COD_FILIAL, NOME_FILIAL, CIDADE, UF) ligada por COD_EMPRESA + FILIAL. Cargo: VW_CARGOS ' ||
   '(COD, NOME) = CARGO. Centro de custo: VW_CENTRO_DE_CUSTO (COD_EMPRESA, COD, NOME) = COD_CCUSTO. FÉRIAS: FERIAS, ' ||
   'parcelas DT_SAIDA_PARCn / DT_RETORNO_PARCn / NUM_DIAS_PARCn (n = 1, 2, 4); "de férias no mês" = alguma parcela com ' ||
   'saída <= último dia do mês E retorno >= primeiro dia; IND_SITUACAO_PERIODO: P pendente, G gozado, C cancelado, ' ||
   'Q quitado, R parcial. HISTÓRICO (afastamentos, desligamentos, mudanças de cargo/salário): HISTORICO_CADASTRAL ' ||
   '(COD_FATO = FATO.COD, VALOR_FATO, DT_VIGENCIA). FOLHA: HIST_FINANCEIRO (DATA_REF, COD_OCORR, DC_OCORR, VALOR). ' ||
   'DATAS: DATE ''2026-12-01'', TRUNC(data, ''MM''), ADD_MONTHS, TO_CHAR(data, ''MM''). Se o banco devolver erro, ' ||
   'corrija pelo texto do erro (coluna inexistente → confira em sql_catalogo) e tente de novo, no máximo 2 vezes. ' ||
   'Na resposta, diga o recorte que o SQL usou (empresa, período, situação).',
   'POST', '/chatbot/consultas/v1/sql',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"p_matricula_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"matricula"},
     {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
     {"nome":"sql","tipo":"string","local":"body","origem":"modelo","obrigatorio":true,
      "descricao":"Um único SELECT (ou WITH ... SELECT) Oracle, só com objetos e colunas do sql_catalogo, sem esquema, sem ; e sem comentários."},
     {"nome":"limite","tipo":"number","local":"body","origem":"modelo","obrigatorio":false,
      "descricao":"Máximo de linhas (1 a 500). Padrão 500."}]',
   'Responda com o resultado da consulta. Para número, use o que o SQL contou. Se tem_mais = true, diga que a lista foi cortada em 500 linhas.',
   E'aniversariantes do mês\nquem está de férias no mês\nférias em dezembro na empresa\nadmitidos no período\ndesligados no período\nturnover\nquantos afastados\nhistórico de afastamentos\ncruzar dados de colaboradores\nconsulta personalizada',
   'Consulta os dados do sistema com SQL, respeitando o acesso de quem pergunta.')
) as v(key, name, description, method, path_template, params, response_hint, search_terms, descricao_usuario)
where t.key = 'consultar_quantidade_colaboradores'
  and not exists (select 1 from public.ai_tools x where x.key = v.key);

-- Só nas bases de homologação que têm o esquema IA_<BASE>.
insert into public.ai_base_tools (base_id, tool_id, enabled)
select b.id, n.id, true
from public.ai_bases b
join public.ai_tools n on n.key in ('sql_catalogo', 'consultar_sql')
where b.base_code in ('stefanini-dev', 'natcorp-dev')
  and not exists (select 1 from public.ai_base_tools x where x.base_id = b.id and x.tool_id = n.id);

-- Agentes e módulos: os mesmos da contagem.
insert into public.ai_agent_tools (agent_id, tool_id)
select a.agent_id, n.id
from public.ai_agent_tools a
join public.ai_tools o on o.id = a.tool_id and o.key = 'consultar_quantidade_colaboradores'
join public.ai_tools n on n.key in ('sql_catalogo', 'consultar_sql')
where not exists (select 1 from public.ai_agent_tools x where x.agent_id = a.agent_id and x.tool_id = n.id);

insert into public.ai_tool_modules (tool_id, modulo, submodulo)
select n.id, m.modulo, m.submodulo
from public.ai_tool_modules m
join public.ai_tools o on o.id = m.tool_id and o.key = 'consultar_quantidade_colaboradores'
join public.ai_tools n on n.key in ('sql_catalogo', 'consultar_sql')
where not exists (
  select 1 from public.ai_tool_modules x
  where x.tool_id = n.id and x.modulo = m.modulo and coalesce(x.submodulo, '') = coalesce(m.submodulo, ''));
