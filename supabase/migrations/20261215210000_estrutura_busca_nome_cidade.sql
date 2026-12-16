-- BUSCA POR NOME/CIDADE NAS FERRAMENTAS DE ESTRUTURA — NÃO APLICADA.
--
-- QA de 15/12/2026 (stefanini-dev): "Stefanini Data e Analytics" não achava a
-- empresa 27 (o ORDS mostrava só o nome abreviado "SCALA") e "Campina Grande" não
-- virava filial. Desde 15/12 o ORDS (homologação, 8 bases) aceita:
--   estrutura/v1/empresa: `nome` (nome + nome_abrev, sem acento/caixa, por partes)
--   estrutura/v1/filial : `nome` e `cidade`, empresa opcional
-- Plano: docs/qa/plano-correcoes-nati-2026-12-15.md, problema 4B.
--
-- PRÉ-REQUISITO: código com `buscaNoServidor` e o filtro local de nome/cidade
-- (tool-builder.ts / tool-cache.ts) publicado. Em base cujo ORDS ainda não tenha o
-- parâmetro, o filtro local cobre (a API ignora o parâmetro e devolve a lista).
-- O `termo` continua (filtro local sobre a lista em cache); a descrição passa a
-- preferir `nome`.
--
-- Idempotente: só acrescenta o parâmetro que ainda não existe.
-- Reversão: supabase/reverts/20261215210000_estrutura_busca_nome_cidade.revert.sql
-- Depois de aplicar: npm run embed:tools (as descrições mudaram).
-- ATENÇÃO: NÃO rode `npm run seed:natcorp` depois disto sem antes levar nome/cidade
-- para scripts/natcorp-tools.ts — o seed já diverge do banco (descrição, cache_ttl)
-- e regravaria os params sem os dois campos.

update public.ai_tools
set params = params || jsonb_build_array(jsonb_build_object(
      'nome', 'nome', 'tipo', 'string', 'local', 'query', 'origem', 'modelo', 'obrigatorio', false,
      'descricao', 'NOME da empresa como o usuário disse (razão social ou nome comercial, ex.: "Stefanini Data e Analytics", "Orbitall Atendimento", "W3haus"). A busca ignora acento e maiúscula e casa por partes. Use SEMPRE que o usuário citar a empresa pelo nome, ANTES de qualquer outra ferramenta; se vier mais de uma, pergunte qual.'))
where key = 'estrutura_empresas'
  and not exists (select 1 from jsonb_array_elements(params) p where p->>'nome' = 'nome');

update public.ai_tools
set params = params || jsonb_build_array(jsonb_build_object(
      'nome', 'nome', 'tipo', 'string', 'local', 'query', 'origem', 'modelo', 'obrigatorio', false,
      'descricao', 'NOME ou SIGLA da filial (ou da empresa dona dela), como o usuário disse. Casa por partes, sem acento/maiúscula.'))
where key = 'estrutura_filiais'
  and not exists (select 1 from jsonb_array_elements(params) p where p->>'nome' = 'nome');

update public.ai_tools
set params = params || jsonb_build_array(jsonb_build_object(
      'nome', 'cidade', 'tipo', 'string', 'local', 'query', 'origem', 'modelo', 'obrigatorio', false,
      'descricao', 'CIDADE da filial (ex.: "Campina Grande", "Porto Alegre"). Pode ser usada SEM empresa: devolve as filiais de todas as empresas naquela cidade, cada uma com cod_empresa e cod_filial. Se vier mais de uma, pergunte qual (ou some, se o usuário pediu todas).'))
where key = 'estrutura_filiais'
  and not exists (select 1 from jsonb_array_elements(params) p where p->>'nome' = 'cidade');

-- O `termo` passa a dizer que `nome`/`cidade` são preferíveis.
update public.ai_tools
set params = (
  select jsonb_agg(case when p->>'nome' = 'termo'
                        then p || jsonb_build_object('descricao', 'Filtro LOCAL por nome sobre a lista já carregada. Prefira o parâmetro nome (e cidade, nas filiais), que busca no servidor.')
                        else p end order by ord)
  from jsonb_array_elements(params) with ordinality as e(p, ord))
where key in ('estrutura_empresas', 'estrutura_filiais')
  and exists (select 1 from jsonb_array_elements(params) p where p->>'nome' = 'termo' and p->>'descricao' not like 'Filtro LOCAL%');

-- A descrição passa a mandar usar `nome`/`cidade`. Marcador: "[busca nome]".
update public.ai_tools
set description = description || ' [busca nome] Se o usuário citou a empresa pelo NOME (razão social ou nome comercial), passe-o em nome: o servidor busca e devolve só as que casam.'
where key = 'estrutura_empresas' and description not like '%[busca nome]%';

update public.ai_tools
set description = description || ' [busca nome] Se o usuário citou a filial pelo NOME ou pela CIDADE, passe nome ou cidade (empresa é opcional): o servidor devolve só as que casam, cada uma com cod_empresa e cod_filial.'
where key = 'estrutura_filiais' and description not like '%[busca nome]%';
