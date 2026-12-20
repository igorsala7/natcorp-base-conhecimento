-- FOLHA COM IA: pendências por colaborador (20/12/2026, QA de fechamento).
-- Tudo chega ao nível da pessoa: cada achado da conferência (uma linha por matrícula × regra) traz o que aconteceu,
-- o que fazer e a tela onde corrigir. A NATI LÊ a fila (folha_ia_pendencias) e SUGERE a correção; quem trata
-- (CORRIGIDO, EXPLICADO, ACEITO com justificativa) é o analista, na tela "Análise da folha com IA".
-- Oracle: PKG_IA_FOLHA_NATI.pendencias + ORDS consultas/v1/folha_ia_pendencias (16_nati_pendencias_ords.sql).
-- Só na base natcorp. Idempotente. Reversão: supabase/reverts/20261220040000_folha_ia_pendencias.revert.sql
-- Depois de aplicar: npm run embed:tools e npm run embed:tools:base.
insert into public.ai_tools (
  key, name, description, method, path_template, auth_type, params, response_hint, active,
  body_mode, guard, cache_ttl, loop, endpoint_kind, external_url, credential_id, system_prompt,
  always_include, panel_scope, exclude_self, cache_scope, search_terms, prioridade,
  grupo_ambiguidade, descricao_usuario, selecionavel_no_chat, identity_mode, protegida_de_bloqueio, acao_em_lista
)
select 'folha_ia_pendencias', 'Folha com IA: pendências por colaborador',
       'PENDÊNCIAS DA CONFERÊNCIA DA FOLHA, PESSOA A PESSOA (o que impede fechar): para cada colaborador, a regra que ' ||
       'disparou (ativo sem folha, líquido negativo, voltou à folha após um mês sem pagamento, líquido fora do normal, ' ||
       'base de INSS zerada, salário abaixo do piso, FGTS fora da alíquota, verba nova de valor alto...), o que aconteceu ' ||
       'com valores, O QUE FAZER e a TELA onde corrigir, filial, centro de custo, cargo e o status (ABERTO, CORRIGIDO, ' ||
       'EXPLICADO, ACEITO). Traz também o resumo por regra (abertos × tratados). Filtre por regra (R02, R05, R11...), ' ||
       'por FILIAL / CCUSTO / CARGO / COLABORADOR (chave) e pagine com inicio. Matrícula e valores só de quem o ' ||
       'usuário tem acesso ao salário.',
       'GET', '/chatbot/consultas/v1/folha_ia_pendencias', t.auth_type,
       ('[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
         {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
         {"nome":"p_usuario","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"usuario"},
         {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
         {"nome":"regra","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código da regra (ex.: R02 ativo sem folha, R05 líquido negativo, R11 voltou à folha). Vazio = todas."},
         {"nome":"dimensao","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"FILIAL, CCUSTO, CARGO ou COLABORADOR. Vazio = empresa inteira."},
         {"nome":"chave","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Código da filial, do centro de custo, do cargo ou a matrícula."},
         {"nome":"status","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,"descricao":"ABERTO (padrão), CORRIGIDO, EXPLICADO, ACEITO ou TODOS."},
         {"nome":"limite","tipo":"number","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Quantas (padrão 30, máximo 100)."},
         {"nome":"inicio","tipo":"number","local":"query","origem":"modelo","obrigatorio":false,"descricao":"Quantas pular (paginação; 0 = do começo)."}]')::jsonb,
       'Liste as pendências com matrícula, onde (filial e centro de custo), o que aconteceu, o valor, O QUE FAZER e a ' ||
       'tela como vem («Nome» (Caminho)). Ofereça a tabela completa. Diga que o analista marca CORRIGIDO, EXPLICADO ' ||
       'ou ACEITO na tela Análise da folha com IA; você não altera nada. Use o resumo por regra para dizer quanto falta.',
       true, null, null, null, null, t.endpoint_kind, null, t.credential_id, t.system_prompt,
       false, t.panel_scope, false, t.cache_scope,
       E'pendências da folha\no que falta para fechar a folha\nquem ficou sem folha\nlista de colaboradores com erro na folha\n' ||
       E'o que corrigir na folha\nativos sem folha\nlíquido negativo\ninsuficiência de saldo por colaborador\n' ||
       E'quem voltou à folha\npendências da filial\npendências do colaborador\nachados da conferência',
       t.prioridade, null, 'Mostra, pessoa a pessoa, o que impede fechar a folha e como corrigir.', true, t.identity_mode, true, null
from public.ai_tools t
where t.key = 'folha_ia_resumo'
  and not exists (select 1 from public.ai_tools x where x.key = 'folha_ia_pendencias');

-- a regra nova vale para todas as ferramentas da folha (a instrução é a mesma em todas)
update public.ai_tools
   set system_prompt = system_prompt ||
       ' (9) Para "posso fechar?", use fechamento.bloqueios de folha_ia_resumo (regra fixa, não é a IA). Para chegar à ' ||
       'PESSOA, use folha_ia_pendencias: para cada colaborador diga o que aconteceu, o que fazer e a tela («Nome» ' ||
       '(Caminho)). Você SUGERE a correção; quem corrige e marca CORRIGIDO, EXPLICADO ou ACEITO (com justificativa) é ' ||
       'o analista, na tela Análise da folha com IA. Nunca diga que alterou algo.'
 where key like 'folha\_ia\_%' escape '\' and system_prompt not like '%(9) Para "posso fechar?"%';

insert into public.ai_base_tools (base_id, tool_id, enabled)
select b.id, n.id, true
from public.ai_bases b
join public.ai_tools n on n.key = 'folha_ia_pendencias'
where b.base_code = 'natcorp'
  and not exists (select 1 from public.ai_base_tools x where x.base_id = b.id and x.tool_id = n.id);

insert into public.ai_agent_tools (agent_id, tool_id)
select a.agent_id, n.id
from public.ai_agent_tools a
join public.ai_tools o on o.id = a.tool_id and o.key = 'folha_ia_resumo'
join public.ai_tools n on n.key = 'folha_ia_pendencias'
where not exists (select 1 from public.ai_agent_tools x where x.agent_id = a.agent_id and x.tool_id = n.id);
