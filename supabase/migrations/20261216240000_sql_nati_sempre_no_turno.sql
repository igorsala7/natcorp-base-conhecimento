-- consultar_sql SEMPRE no turno (16/12/2026). No widget, "qual foi a rotatividade dos últimos 12 meses na
-- Stefanini Data e Analytics?" ficou sem a ferramenta: a triagem semântica escolheu 8 outras e a NATI
-- respondeu que não havia como calcular — com IA_PAINEL_QUADRO pronto no banco. Só as bases do piloto
-- (stefanini-dev, natcorp-dev) têm a ferramenta ligada, então nada muda nas demais.
-- Reversão: update public.ai_tools set always_include = false where key = 'consultar_sql';
update public.ai_tools set always_include = true where key = 'consultar_sql';
