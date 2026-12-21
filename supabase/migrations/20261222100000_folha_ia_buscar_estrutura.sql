-- 22/12/2026: folha_ia_buscar ganha unidade administrativa, atividade e unidade de negócio (pedido do Igor para a
-- investigação; o endpoint Oracle consultas/v1/folha_ia_buscar já aceita os três). Idempotente.
-- Reversão: supabase/reverts/20261222100000_folha_ia_buscar_estrutura.revert.sql
-- Depois de aplicar: npm run embed:tools e npm run embed:tools:base -- <base>.
update public.ai_tools t
   set params = t.params || '[
         {"nome":"unidade_adm","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código da unidade administrativa."},
         {"nome":"atividade","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código da atividade."},
         {"nome":"unidade_negocio","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código da unidade de negócio."}]'::jsonb,
       description = replace(t.description, 'filial, centro de custo, cargo,', 'filial, centro de custo, unidade administrativa, atividade, unidade de negócio, cargo,')
 where t.key = 'folha_ia_buscar'
   and not exists (select 1 from jsonb_array_elements(t.params) e where e->>'nome' = 'unidade_adm');
