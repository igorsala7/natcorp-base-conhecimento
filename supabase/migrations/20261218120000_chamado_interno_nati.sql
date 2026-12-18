-- CHAMADO INTERNO PELA NATI (18/12/2026, decisão do Igor: app 500 de cada cliente; operador, gestor e colaborador).
--
-- Do lado Oracle (natcorp-sistema/portal/oracle/ia/chamado): <BASE>.PKG_IA_CHAMADO reproduz a regra do app 500
-- (p11 abrir: responsável por carga, SLA da fase 01, 1º desdobramento, e-mails; p13 comentário do solicitante:
-- pendência vai ao atendente, e-mail aos responsáveis) e endpoints no módulo chatbot (OAuth + key).
--
-- Seis ferramentas. As duas que GRAVAM (abrir, responder) têm o guard `confirmation_detalhada`: a NATI mostra os
-- valores e só grava depois do "sim" — quem executa é o servidor, com os argumentos exatos que foram mostrados.
-- `chamado_meus` declara a ação "Responder" (cartão com campo de mensagem): o clique já é a confirmação, e
-- /api/v1/acao revalida. `chamado_novidades` não é oferecida ao modelo (selecionavel_no_chat = false): quem chama é
-- o widget, para o aviso de retorno novo.
--
-- Identidade (empresa, matrícula, painel) vem do token do widget (origem `identidade`) — o modelo não a vê nem a troca.
-- O dono do chamado é conferido no banco (empresa E matrícula).
--
-- Só na homologação (stefanini-dev, natcorp-dev) por enquanto (piloto). Idempotente.
-- Reversão: supabase/reverts/20261218120000_chamado_interno_nati.revert.sql
-- Depois de aplicar: npm run embed:tools e npm run embed:tools:base.

insert into public.ai_tools (
  key, name, description, method, path_template, auth_type, params, response_hint, active,
  body_mode, guard, cache_ttl, loop, endpoint_kind, external_url, credential_id, system_prompt,
  always_include, panel_scope, exclude_self, cache_scope, search_terms, prioridade,
  grupo_ambiguidade, descricao_usuario, selecionavel_no_chat, identity_mode, protegida_de_bloqueio, acao_em_lista
)
select v.key, v.name, v.description, v.method, v.path_template, t.auth_type, v.params::jsonb, v.response_hint, true,
       null, v.guard, null, null, t.endpoint_kind, null, t.credential_id, '',
       false, t.panel_scope, false, t.cache_scope, v.search_terms, t.prioridade,
       null, v.descricao_usuario, v.selecionavel, t.identity_mode, true, v.acao::jsonb
from public.ai_tools t
cross join (values
  ('chamado_areas', 'Chamado interno: áreas para abrir chamado',
   'ÁREAS E SUB-ÁREAS em que a pessoa pode abrir um CHAMADO INTERNO (app Chamado Interno). Chame ANTES de abrir um ' ||
   'chamado, para mostrar as opções e pegar os códigos. Lista vazia = não há área disponível para este perfil: diga isso ' ||
   'e não tente abrir.',
   'GET', '/chatbot/consultas/v1/chamado_areas',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"}]',
   'Mostre as áreas (e as sub-áreas da área que interessa) pelo NOME, nunca pelo código. Prioridade: Urgente, Alta, Normal, Baixa.',
   null, E'abrir chamado\nabrir um chamado interno\nquero abrir um chamado\npreciso de suporte do RH\nfalar com o DP\nsolicitar atendimento',
   'Mostra as áreas em que você pode abrir um chamado interno.', true, null),
  ('chamado_abrir', 'Chamado interno: abrir chamado',
   'ABRE UM CHAMADO INTERNO em nome de QUEM PERGUNTA (o mesmo do app Chamado Interno → Novo Chamado). Antes: chame ' ||
   'chamado_areas e combine com a pessoa a ÁREA (obrigatória), a SUB-ÁREA (se a área tiver), o MOTIVO (curto, até 70 ' ||
   'letras), a DESCRIÇÃO (o que ela precisa, com as palavras dela) e a PRIORIDADE (1 Urgente, 2 Alta, 3 Normal, 4 Baixa; ' ||
   'se ela não disser, 4). Só chame quando tiver tudo. O sistema pede a confirmação da pessoa antes de gravar.',
   'POST', '/chatbot/consultas/v1/chamado_abrir',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"p_matricula_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"matricula"},
     {"nome":"p_painel","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"portal"},
     {"nome":"area","tipo":"number","local":"body","origem":"modelo","obrigatorio":true,"descricao":"Código da área (de chamado_areas)."},
     {"nome":"sub_area","tipo":"number","local":"body","origem":"modelo","obrigatorio":false,"descricao":"Código da sub-área (de chamado_areas), quando a área tiver."},
     {"nome":"motivo","tipo":"string","local":"body","origem":"modelo","obrigatorio":true,"descricao":"Motivo do contato, curto (até 70 caracteres)."},
     {"nome":"descricao","tipo":"string","local":"body","origem":"modelo","obrigatorio":true,"descricao":"O que a pessoa precisa, com as palavras dela (até 4000 caracteres)."},
     {"nome":"prioridade","tipo":"number","local":"body","origem":"modelo","obrigatorio":false,"descricao":"1 Urgente, 2 Alta, 3 Normal, 4 Baixa. Padrão 4."}]',
   'Diga o número do chamado, quem é o responsável e o prazo. Se voltar "erro", leia a frase para a pessoa.',
   'confirmation_detalhada', E'abrir chamado\nabrir chamado interno\ncriar chamado\nregistrar chamado\npreciso de ajuda do RH\nquero falar com o departamento pessoal',
   'Abre um chamado interno em seu nome, depois que você confirma.', true, null),
  ('chamado_meus', 'Chamado interno: meus chamados',
   'MEUS CHAMADOS INTERNOS: os chamados que QUEM PERGUNTA abriu (abertos primeiro), com situação, área, última mensagem ' ||
   'e quantos RETORNOS NOVOS do atendente ainda não foram vistos. Use para "meus chamados", "como está meu chamado", ' ||
   '"tem resposta no meu chamado?".',
   'GET', '/chatbot/consultas/v1/chamado_meus',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"p_matricula_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"matricula"}]',
   'Liste número, assunto, situação e retornos novos. Para ler a conversa de um, use chamado_detalhe.',
   null, E'meus chamados\nmeu chamado\nsituação do meu chamado\nresposta do chamado\nretorno do chamado\nchamados abertos',
   'Mostra os seus chamados internos e as respostas novas.', true,
   '{"tool":"chamado_responder","lista":"itens","chave_item":"num_chamado","param_item":"num_chamado","titulo":"assunto","detalhe":"situacao","variantes":[{"valor":"R","rotulo":"Enviar mensagem"}],"campos":[{"nome":"mensagem","rotulo":"Sua mensagem para o atendente","obrigatorio":true,"multilinha":true}],"lote":false}'),
  ('chamado_detalhe', 'Chamado interno: conversa do chamado',
   'A CONVERSA DE UM CHAMADO INTERNO de quem pergunta: as mensagens (de quem, quando, o quê), a situação e o responsável. ' ||
   'Só abre chamado da própria pessoa. Ao ler, os retornos ficam marcados como vistos.',
   'GET', '/chatbot/consultas/v1/chamado_detalhe',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"p_matricula_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"matricula"},
     {"nome":"num_chamado","tipo":"number","local":"query","origem":"modelo","obrigatorio":true,"descricao":"Número do chamado."}]',
   'Mostre a conversa em ordem, com a mais recente em destaque. Se pode_responder = S, ofereça responder.',
   null, E'ver chamado\nconversa do chamado\no que responderam no chamado\ndetalhe do chamado',
   'Mostra a conversa de um chamado seu.', true, null),
  ('chamado_responder', 'Chamado interno: responder chamado',
   'ENVIA UMA MENSAGEM de quem pergunta num chamado interno DELE (o mesmo do botão Comentar do app): o atendente é ' ||
   'avisado. Só para chamados aguardando atendimento, em andamento ou suspensos. O sistema pede a confirmação antes.',
   'POST', '/chatbot/consultas/v1/chamado_responder',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"p_matricula_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"matricula"},
     {"nome":"num_chamado","tipo":"number","local":"body","origem":"modelo","obrigatorio":true,"descricao":"Número do chamado."},
     {"nome":"mensagem","tipo":"string","local":"body","origem":"modelo","obrigatorio":true,"descricao":"A mensagem da pessoa para o atendente, com as palavras dela."}]',
   'Confirme que a mensagem foi enviada e que o atendente foi avisado.',
   'confirmation_detalhada', E'responder chamado\nmandar mensagem no chamado\nresponder o atendente',
   'Envia a sua mensagem num chamado seu, depois que você confirma.', true, null),
  ('chamado_novidades', 'Chamado interno: retornos novos',
   'Quantos retornos de atendente a pessoa ainda não viu nos chamados dela. Usada pelo aviso do widget.',
   'GET', '/chatbot/consultas/v1/chamado_novidades',
   '[{"nome":"key","tipo":"string","local":"query","origem":"credencial","descricao":"","obrigatorio":true,"campoCredencial":"session_key"},
     {"nome":"p_empresa_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"cod_empresa"},
     {"nome":"p_matricula_user","tipo":"string","local":"query","origem":"identidade","descricao":"","obrigatorio":true,"campoIdentidade":"matricula"}]',
   null, null, E'retornos novos dos chamados', 'Retornos novos nos seus chamados.', false, null)
) as v(key, name, description, method, path_template, params, response_hint, guard, search_terms, descricao_usuario, selecionavel, acao)
where t.key = 'consultar_sql'
  and not exists (select 1 from public.ai_tools x where x.key = v.key);

insert into public.ai_base_tools (base_id, tool_id, enabled)
select b.id, n.id, true
from public.ai_bases b
join public.ai_tools n on n.key like 'chamado\_%' escape '\'
where b.base_code in ('stefanini-dev', 'natcorp-dev')
  and not exists (select 1 from public.ai_base_tools x where x.base_id = b.id and x.tool_id = n.id);

-- Sem vínculo de agente a ferramenta de escrita não é oferecida (tool-builder): os mesmos agentes do SQL.
insert into public.ai_agent_tools (agent_id, tool_id)
select a.agent_id, n.id
from public.ai_agent_tools a
join public.ai_tools o on o.id = a.tool_id and o.key = 'consultar_sql'
join public.ai_tools n on n.key like 'chamado\_%' escape '\'
where not exists (select 1 from public.ai_agent_tools x where x.agent_id = a.agent_id and x.tool_id = n.id);
