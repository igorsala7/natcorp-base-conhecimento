-- Desfaz 20261216210000: devolve descrição e parâmetros guardados antes da mudança.
update public.ai_tools t
set description = b.description, params = b.params
from public._bkp_tools_sql_20261216 b
where b.key = t.key;
drop table if exists public._bkp_tools_sql_20261216;
