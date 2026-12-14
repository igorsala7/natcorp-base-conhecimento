-- =====================================================================
-- Ferramentas de destino ORACLE (conexão direta com o banco do cliente)
--
-- Uma credencial `oracle` por base guarda endereço, usuário e senha (cifrados
-- em ai_base_credential_secrets, como as demais). A ferramenta com
-- `endpoint_kind = 'oracle'` guarda a chamada PL/SQL no `path_template` e usa a
-- credencial Oracle da base em que roda. Ver src/lib/integrations/oracle-call.ts.
--
-- As listas de auth_type da credencial e da ferramenta andam juntas (ver
-- 20260809160000_ai_tools_oauth2_user.sql). Idempotente: re-rodável.
--
-- REVERTER (só sem nenhuma linha usando 'oracle'):
--   alter table public.ai_base_credentials drop constraint if exists ai_base_credentials_auth_type_check;
--   alter table public.ai_base_credentials add constraint ai_base_credentials_auth_type_check
--     check (auth_type in ('none','basic','api_key','bearer','oauth2','oauth2_user'));
--   (o mesmo para ai_tools_auth_type_check; e ai_tools_endpoint_kind_check com ('base','external'))
-- =====================================================================

alter table public.ai_base_credentials
  drop constraint if exists ai_base_credentials_auth_type_check;
alter table public.ai_base_credentials
  add constraint ai_base_credentials_auth_type_check
  check (auth_type in ('none', 'basic', 'api_key', 'bearer', 'oauth2', 'oauth2_user', 'oracle'));

alter table public.ai_tools
  drop constraint if exists ai_tools_auth_type_check;
alter table public.ai_tools
  add constraint ai_tools_auth_type_check
  check (auth_type in ('none', 'basic', 'api_key', 'bearer', 'oauth2', 'oauth2_user', 'oracle'));

alter table public.ai_tools
  drop constraint if exists ai_tools_endpoint_kind_check;
alter table public.ai_tools
  add constraint ai_tools_endpoint_kind_check
  check (endpoint_kind in ('base', 'external', 'oracle'));
