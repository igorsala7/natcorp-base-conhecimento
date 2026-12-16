-- Desfaz 20261216230000: tira o bloco das visões curadas da descrição do consultar_sql.
update public.ai_tools
set description = replace(regexp_replace(description, 'VISÕES CURADAS — COMECE POR ELAS.*?MAPA DAS TABELAS DE ORIGEM \(use só se as visões curadas não tiverem o dado; colunas JÁ CONFIRMADAS', 'MAPA (colunas JÁ CONFIRMADAS'), ' [curadas]', '')
where key = 'consultar_sql';
