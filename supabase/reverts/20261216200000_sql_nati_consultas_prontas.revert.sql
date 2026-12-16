-- Desfaz 20261216200000: tira os parâmetros e o trecho "[prontas]" das duas ferramentas.
update public.ai_tools
set params = (select coalesce(jsonb_agg(p), '[]'::jsonb) from jsonb_array_elements(params) p where p->>'nome' not in ('consultas', 'consulta', 'parametros')),
    description = regexp_replace(description, ' \[prontas\].*$', '')
where key in ('sql_catalogo', 'consultar_sql');
