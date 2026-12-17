-- Reverte 20261217110000: devolve descrição e params do consultar_sql.
update public.ai_tools t set description = b.description, params = b.params
  from public._bkp_consultar_sql_20261217 b where t.key = b.key;
