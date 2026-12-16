-- REVERTE 20261215210000_estrutura_busca_nome_cidade.sql. Idempotente. NÃO APLICADA.
-- Só toca o que a migration deixou marcado: o `termo` com a descrição "Filtro LOCAL…",
-- os params `nome`/`cidade` QUE ELA ACRESCENTOU (reconhecidos pela descrição) e o
-- sufixo " [busca nome] …" da descrição da ferramenta. O que existia antes fica.

update public.ai_tools t
set params = (
  select jsonb_agg(
           case when p->>'nome' = 'termo' and p->>'descricao' like 'Filtro LOCAL%'
                then p || jsonb_build_object('descricao', 'Se o usuário citou um NOME (não um código), informe-o aqui: o servidor filtra a lista por nome (ex.: ''Natcorp'', ''Matriz''). Vazio = lista completa.')
                else p end order by ord)
  from jsonb_array_elements(t.params) with ordinality as e(p, ord)
  where not (p->>'nome' = 'nome' and (p->>'descricao' like 'NOME da empresa como o usuário disse%' or p->>'descricao' like 'NOME ou SIGLA da filial%'))
    and not (p->>'nome' = 'cidade' and p->>'descricao' like 'CIDADE da filial%'))
where t.key in ('estrutura_empresas', 'estrutura_filiais')
  and t.params is not null
  and exists (
    select 1 from jsonb_array_elements(t.params) p
    where (p->>'nome' = 'termo' and p->>'descricao' like 'Filtro LOCAL%')
       or (p->>'nome' in ('nome', 'cidade') and (p->>'descricao' like 'NOME da empresa como%' or p->>'descricao' like 'NOME ou SIGLA da filial%' or p->>'descricao' like 'CIDADE da filial%')));

update public.ai_tools
set description = rtrim(split_part(description, ' [busca nome]', 1))
where key in ('estrutura_empresas', 'estrutura_filiais') and description like '%[busca nome]%';
