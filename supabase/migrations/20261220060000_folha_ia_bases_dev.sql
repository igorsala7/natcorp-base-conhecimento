-- FOLHA PRONTA NAS BASES DE HOMOLOGAÇÃO (20/12/2026, pedido do Igor: "aplique esse projeto todo em todas as bases
-- de homologação").
--
-- Do lado Oracle (sys-nathome), o projeto inteiro foi instalado nos 7 esquemas com folha: NATCORP, INCOR, LEADEC,
-- SAUDE, STEFANINI, REDEFLEX e C100 (natcorp-sistema/modernizacao-apex/banco/folha-ia/gerar_base.py), com os
-- endpoints consultas/v1/folha_ia_* no módulo chatbot de cada um (API_<CLIENTE>; REDEFLEX e C100 no próprio dono).
-- A página 9181:230 foi para o app de folha de cada workspace (918102, 918107, 918110, 918116, 918122, 918130).
--
-- Aqui: as 8 ferramentas folha_ia_* (já existentes, globais) passam a valer também nas bases -dev desses clientes.
-- Fica de fora a realfood-dev: o esquema REALFOOD não existe na homologação (os sinônimos de API_REALFOOD apontam
-- para o nada). A c100-dev entra ligada, mas a base segue DESATIVADA até o usuário mandar ligar.
-- Idempotente. Reversão: supabase/reverts/20261220060000_folha_ia_bases_dev.revert.sql
-- Depois de aplicar: npm run embed:tools:base -- <base> para cada base da lista.

insert into public.ai_base_tools (base_id, tool_id, enabled)
select b.id, n.id, true
from public.ai_bases b
join public.ai_tools n on n.key like 'folha\_ia\_%' escape '\'
where b.base_code in ('natcorp-dev', 'incor-dev', 'leadec-dev', 'saude-dev', 'stefanini-dev', 'redeflex-dev', 'c100-dev')
  and not exists (select 1 from public.ai_base_tools x where x.base_id = b.id and x.tool_id = n.id);
