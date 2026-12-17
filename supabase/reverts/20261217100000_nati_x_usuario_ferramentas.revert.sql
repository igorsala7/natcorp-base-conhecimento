-- Reverte 20261217100000: devolve params e cache_scope do backup.
update public.ai_tools t
   set params = b.params, cache_scope = b.cache_scope
  from public._bkp_tools_xusuario_20261217 b
 where t.key = b.key;
