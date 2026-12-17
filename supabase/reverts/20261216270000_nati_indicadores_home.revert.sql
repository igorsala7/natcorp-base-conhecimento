-- Desfaz 20261216270000: tira o bloco "[indicadores-home]" (vai até o fim da descrição).
update public.ai_tools
set description = rtrim(substr(description, 1, strpos(description, ' [indicadores-home]') - 1))
where key = 'consultar_sql' and strpos(description, ' [indicadores-home]') > 0;
