-- NATI: identidade do usuário nas 37 ferramentas de API em que o MODELO escolhe empresa/matrícula/CPF
-- (17/12/2026, revisão de segurança, achado P0 do revisor de API).
--
-- Antes: nenhuma identidade ia ao ORDS. Os handlers que filtram por acesso fazem
-- "(:P_USUARIO is null or pkg_acesso_api.acesso(:P_USUARIO, emp, mat) = 'S')" — sem o cabeçalho
-- x-usuario, NÃO filtravam nada, e um operador com empresas restritas lia qualquer empresa.
-- Agora:
--   1. cabeçalho x-usuario (origem identidade, nunca do modelo) em todas elas — o ORDS que já
--      lê o cabeçalho passa a filtrar; o que não lê ignora. A trava principal está no servidor
--      (guard empresa_liberada_po em tool-builder.ts/guards.ts), que vale para todas.
--   2. cache dessas ferramentas por USUÁRIO: com o recorte por pessoa, cache global/por empresa
--      serviria a resposta de um usuário a outro.
-- Idempotente (não duplica o parâmetro). Reversão:
--   supabase/reverts/20261217100000_nati_x_usuario_ferramentas.revert.sql

create table if not exists public._bkp_tools_xusuario_20261217 as
select key, params, cache_scope from public.ai_tools where key in ('bi_avaliacoes','bi_contrato_gestao','bi_dependentes','bi_medicina','bi_recrutamento_selecao','bi_seguranca','bi_treinamento_qualitativo','bi_treinamento_quantitativo','candidatos_externos','candidatos_internos','candidatos_selecionados','chatbot_consultas_auxilio_creche','consultar_beneficios','consultar_feedback','consultar_ferias','consultar_marcacoes','frequencia_escala_2','frequencia_req_trat_bat','frequencia_resultado_apuracao_detalhe','historico_financeiro','historico_financeiro_meses','linha_tempo','linha_tempo_fato','pagamento_colaboradores','pagamento_contas_empresas','processo_seletivo_status_candidato','relatorio_aviso_ferias','relatorio_aviso_ferias_meses','relatorio_espelho_ponto','relatorio_informe_rendimentos','relatorio_recibo_pagamento','requisicoes_exames_cand','requisicoes_exames_colab','resultado_apuracao_ponto','selecao_curriculo_arquivo','sesmt_procedimentos','usuarios_usuarios_fotos_2');
alter table public._bkp_tools_xusuario_20261217 enable row level security;
revoke all on public._bkp_tools_xusuario_20261217 from anon, authenticated;

update public.ai_tools
   set params = coalesce(params, '[]'::jsonb) || '[{"nome":"x-usuario","tipo":"string","local":"header","origem":"identidade","descricao":"Usuário logado: o ORDS aplica o acesso dele (17/12/2026).","obrigatorio":true,"campoIdentidade":"usuario"}]'::jsonb
 where key in ('bi_avaliacoes','bi_contrato_gestao','bi_dependentes','bi_medicina','bi_recrutamento_selecao','bi_seguranca','bi_treinamento_qualitativo','bi_treinamento_quantitativo','candidatos_externos','candidatos_internos','candidatos_selecionados','chatbot_consultas_auxilio_creche','consultar_beneficios','consultar_feedback','consultar_ferias','consultar_marcacoes','frequencia_escala_2','frequencia_req_trat_bat','frequencia_resultado_apuracao_detalhe','historico_financeiro','historico_financeiro_meses','linha_tempo','linha_tempo_fato','pagamento_colaboradores','pagamento_contas_empresas','processo_seletivo_status_candidato','relatorio_aviso_ferias','relatorio_aviso_ferias_meses','relatorio_espelho_ponto','relatorio_informe_rendimentos','relatorio_recibo_pagamento','requisicoes_exames_cand','requisicoes_exames_colab','resultado_apuracao_ponto','selecao_curriculo_arquivo','sesmt_procedimentos','usuarios_usuarios_fotos_2')
   and not exists (select 1 from jsonb_array_elements(coalesce(params, '[]'::jsonb)) p where lower(p->>'nome') = 'x-usuario');

update public.ai_tools
   set cache_scope = 'user'
 where key in ('bi_avaliacoes','bi_contrato_gestao','bi_dependentes','bi_medicina','bi_recrutamento_selecao','bi_seguranca','bi_treinamento_qualitativo','bi_treinamento_quantitativo','candidatos_externos','candidatos_internos','candidatos_selecionados','chatbot_consultas_auxilio_creche','consultar_beneficios','consultar_feedback','consultar_ferias','consultar_marcacoes','frequencia_escala_2','frequencia_req_trat_bat','frequencia_resultado_apuracao_detalhe','historico_financeiro','historico_financeiro_meses','linha_tempo','linha_tempo_fato','pagamento_colaboradores','pagamento_contas_empresas','processo_seletivo_status_candidato','relatorio_aviso_ferias','relatorio_aviso_ferias_meses','relatorio_espelho_ponto','relatorio_informe_rendimentos','relatorio_recibo_pagamento','requisicoes_exames_cand','requisicoes_exames_colab','resultado_apuracao_ponto','selecao_curriculo_arquivo','sesmt_procedimentos','usuarios_usuarios_fotos_2')
   and cache_scope is distinct from 'user';
