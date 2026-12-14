--------------------------------------------------------------------------------
-- EMBED DO WIDGET — bloco da regiao "PL/SQL Dynamic Content"   [ APEX 19.2 ]
--
-- Substitui o bloco atual por inteiro. Cole um destes em cada painel, trocando
-- as 3 constantes do topo (elas andam JUNTAS, sempre do mesmo painel).
--
-- NAO precisa criar nada no banco: sem funcao, sem schema, sem grant. O bloco ja
-- usa `dbms_crypto` e `apex_json` hoje, entao os privilegios existem.
--
-- Os treze campos sao um conjunto FECHADO, decidido pelo dono. Um cliente que
-- nao recolar este bloco continua funcionando: o servidor le so as chaves que
-- vierem, e as que faltarem contam como AUSENTES. Pela regra de elegibilidade,
-- ausencia FECHA, entao conteudo restrito a uma dimensao que este bloco nao
-- manda nao alcanca ninguem neste cliente -- de proposito, porque a
-- alternativa faria um documento de um centro de custo vazar para a empresa
-- inteira. A tela de elegibilidade avisa quando a base nunca enviou valor
-- numa dimensao.
--
-- Se algum item nao existir como item de aplicacao no APEX do cliente,
-- apex_json.stringify(:ITEM) devolve null e o campo vai nulo. Nao remova a
-- linha: campo ausente e campo nulo tem o mesmo efeito, e manter as treze
-- linhas mantem o bloco igual em todos os clientes, o que e o que permite
-- comparar duas instalacoes.
--
-- ── O QUE MUDA em relacao ao bloco que esta em producao ──────────────────────
--
-- Sao 5 linhas: a variavel `l_exp`, a constante `c_minutos`, o calculo do
-- vencimento e dois campos novos no JSON.
--
--   exp  VALIDADE. Hoje o token nao tem: um copiado da pagina vale PARA SEMPRE
--        e permite consultar como aquele usuario, inclusive alcancando a conta
--        Microsoft vinculada a ele. Com `exp`, ele morre junto com a sessao.
--
--   sid  A SESSAO DO APEX. E o que faz a sessao do widget nascer e morrer com a
--        do painel: o widget separa o armazenamento local por
--        base . usuario . portal . sessao. Novo login = conversa nova, e duas
--        pessoas na mesma maquina nunca se cruzam (estacao de ponto, portaria).
--
-- Nenhum dos dois e campo `p_*`: o servidor os trata como metadado do token, nao
-- como identidade a gravar.
--------------------------------------------------------------------------------

declare
  -- +-------------------------------------------------------------------------+
  -- | OS 3 ANDAM JUNTOS, SEMPRE DO MESMO PAINEL -- senao a identidade nao bate.|
  -- |                                                                         |
  -- |   c_key     chave de RASTREIO DESTE CLIENTE -- nao a do painel. Segredo: |
  -- |             e ela que assina o token. Cada cliente tem a sua (tabela     |
  -- |             ai_base_tracking_keys) e o valor e o MESMO que ja vai no     |
  -- |             bloco da area de gestao (apex/gestao-iframe.sql). Sai do     |
  -- |             admin, em Integracoes > a base > Bloco do APEX.              |
  -- |   c_widget  chave PUBLICA do widget do MESMO espaco (pk_live_...).       |
  -- |   c_slug    slug da documentacao do MESMO espaco.                        |
  -- |                                                                         |
  -- | RECOLAR ESTE BLOCO COM A CHAVE PROPRIA E O QUE FECHA O ACESSO CRUZADO.   |
  -- |                                                                         |
  -- | Por que: a chave do PAINEL e uma so para todos os clientes daquele       |
  -- | painel, e ela mora aqui, em texto puro, dentro do APEX de cada um.       |
  -- | Enquanto este bloco assinar com ela, quem administra o APEX de um        |
  -- | cliente consegue emitir um token dizendo :P_BASE de OUTRO cliente, e o   |
  -- | servidor nao tem como distinguir. Com a chave propria isso acaba: o      |
  -- | servidor escolhe a chave PELA base que o token declara e confere a       |
  -- | assinatura com ELA -- token de um cliente dizendo ser outro nao fecha.   |
  -- |                                                                         |
  -- | A troca e por cliente e sem janela combinada: na primeira vez que um     |
  -- | token assinado com a chave propria chegar, o servidor marca aquele       |
  -- | cliente como migrado (ai_base_tracking_keys.confirmada_em) e, a partir   |
  -- | dali, nunca mais aceita a chave compartilhada PARA ELE. Quem ainda nao   |
  -- | recolou continua funcionando como sempre. So nao volte atras: recolar a  |
  -- | versao antiga, com a chave do painel, derruba a identidade daquele       |
  -- | cliente (o widget passa a dizer que precisa ser aberto de dentro do      |
  -- | painel) ate a chave propria voltar.                                      |
  -- |                                                                         |
  -- | NAO anote aqui a chave de ninguem. Havia um quadro com os prefixos de    |
  -- | chave do Colaborador e do Gestor, e ele deixou de fazer sentido por dois |
  -- | motivos: caderno de chave em arquivo versionado envelhece sem ninguem    |
  -- | notar, e desde 25/09 a tela do admin MOSTRA o texto deste arquivo (a     |
  -- | tela troca c_key por um marcador, mas comentario ela mostra como esta).  |
  -- | Quem diz qual e a chave de cada cliente e a tela, que e onde a chave de  |
  -- | verdade mora.                                                           |
  -- +-------------------------------------------------------------------------+
  c_key    constant varchar2(64)  := 'COLE_A_CHAVE_BASE64_DO_PAINEL';
  c_widget constant varchar2(80)  := 'pk_live_77c1d31cadd25d2768ac7c93167023bf';
  c_slug   constant varchar2(80)  := 'natcorp';
  -- RELATIVO, SEM HOST — e isto conserta uma classe inteira de defeito.
  --
  -- O sistema atende em natcorpbr.com.br E em www.natcorpbr.com.br. Fixar um
  -- host aqui deixa metade dos acessos CROSS-ORIGIN, porque quem abriu o APEX
  -- pode ter digitado qualquer um dos dois. Foi o que aconteceu duas vezes:
  --   16/09  APEX sem www + iframe com www  -> "refused to connect"
  --   23/09  APEX com www + iframe sem www  -> "does not appear in the
  --          frame-ancestors directive", e o script de tema do APEX ainda
  --          batia em "Sandbox access violation" ao tentar ler o iframe.
  -- Tirar ou por o www so troca qual metade quebra.
  --
  -- Com caminho relativo o navegador resolve contra a pagina ATUAL: o iframe
  -- nasce sempre na MESMA origem do APEX. Isso satisfaz de uma vez o
  -- frame-ancestors 'self', o X-Frame-Options: SAMEORIGIN que o proxy injeta,
  -- e o acesso do script de tema do APEX ao documento de dentro.
  --
  -- So volte a usar URL absoluta se o app passar a morar em outro dominio.
  -- Para testar fora do APEX (localhost), troque por 'http://localhost:3008'.
  c_site   constant varchar2(200) := '/natcorp/ia';

  -- NOVO. Validade do token, em minutos. Use o MESMO valor de
  -- Shared Components > Security > Session Management > Maximum Session Idle Time.
  --
  -- MENOR que o timeout do APEX = o widget morre antes do painel (a pessoa ve
  -- "sessao expirada" com o painel ainda vivo). MAIOR = o token sobrevive a
  -- sessao, que e justamente o que viemos fechar. Igual e o que voce quer.
  --
  -- Como este bloco roda a cada renderizacao de pagina, o token se renova
  -- sozinho enquanto a pessoa navega.
  c_minutos constant number := 30;

  -- NOVO (14/12/2026). HOMOLOGACAO x PRODUCAO. O P_BASE do APEX e o nome do owner (INCOR) nos dois ambientes, e o
  -- chatbot tem uma base para cada um ("incor" e "incor-dev"). Na homologacao o token sai com P_BASE || '-DEV' e
  -- cai na base -dev (que esta ligada, com a chave de rastreio dela); o servidor tira o sufixo antes de chamar as
  -- APIs do cliente, que esperam o owner. O ambiente vem do proprio banco: o mesmo bloco serve aos dois, e copiar
  -- a aplicacao de um ambiente para o outro nao leva o ambiente errado junto.
  c_pdb_homologacao constant varchar2(30) := 'PDBHOME';

  -- A CADEIA INTEIRA, dimensionada junta. Em 24/09 eu subi so l_json e l_pay e
  -- deixei l_token em 4000: o token e 'kbt1h.' + base64(payload) + '.' +
  -- base64(mac), e base64 de 6000 bytes ja da 8000 caracteres, entao o payload
  -- passava o primeiro portao e morria no ultimo, longe da causa.
  -- Sao locais de PL/SQL: nao custam nada, e o modo de falha e o widget nao
  -- abrir na sessao de um usuario real. Dimensionar com folga e mais barato que
  -- acertar a conta.
  l_key   raw(32);  l_json varchar2(8000);  l_pay raw(16000);
  l_mac   raw(32);  l_token varchar2(32767);
  l_exp   number;   -- NOVO: vencimento em unix time (segundos, UTC)
  l_base  varchar2(60);

  -- base64url (base64 padrao, sem padding, com - e _)
  function b64url(p raw) return varchar2 is
    v varchar2(32767);
  begin
    v := utl_raw.cast_to_varchar2(utl_encode.base64_encode(p));
    v := replace(replace(v, chr(13)), chr(10));
    return replace(replace(rtrim(v,'='), '+','-'), '/','_');
  end;
begin
  -- 0) NOVO. Vencimento em UTC, SEMPRE: o servidor compara com Date.now(), que e
  --    UTC. Usar o horario local do banco erraria por 3 horas -- o token
  --    nasceria vencido, ou valeria 3 horas a mais que a sessao que ele segue.
  l_exp := round((cast(sys_extract_utc(systimestamp) as date) - date '1970-01-01') * 86400)
           + (c_minutos * 60);

  -- 1) JSON com os dados do usuario logado (apex_json escapa aspas/acentos).
  --    IMPORTANTE: :P_BASE precisa valer 'natcorp' para as ferramentas da IA
  --    carregarem; :P_PERFIL controla gestor x colaborador.
  l_base := upper(:P_BASE)
            || case when sys_context('USERENV', 'CON_NAME') = c_pdb_homologacao then '-DEV' end;

  l_json := '{"p_usuario":'  ||apex_json.stringify(:P_USUARIO)
         || ',"p_empresa":'  ||apex_json.stringify(:P_EMPRESA_USER)
         || ',"p_matricula":'||apex_json.stringify(:P_MATRICULA_USER)
         || ',"p_perfil":'   ||apex_json.stringify(:P_PERFIL)
         || ',"p_portal":'   ||apex_json.stringify(:P_PAINEL)
         || ',"p_base":'     ||apex_json.stringify(l_base)
         || ',"p_filial":'          ||apex_json.stringify(:P_FILIAL)
         || ',"p_centro_custo":'    ||apex_json.stringify(:P_CENTRO_CUSTO)
         || ',"p_unidade_adm":'     ||apex_json.stringify(:P_UNIDADE_ADM)
         || ',"p_unidade_negocio":' ||apex_json.stringify(:P_UNIDADE_NEGOCIO)
         || ',"p_vinculo":'         ||apex_json.stringify(:P_VINCULO)
         || ',"p_sindicato":'       ||apex_json.stringify(:P_SINDICATO)
         -- NOVO: sessao do painel. Amarra a sessao do widget a do APEX.
         || ',"sid":'        ||apex_json.stringify(v('APP_SESSION'))
         -- NOVO: validade. FM sem mascara de grupo -- em NLS pt_BR o padrao
         -- produziria "exp":1.755.000.000, que e JSON invalido, e o token seria
         -- recusado INTEIRO sem nada apontar para o numero como culpado.
         || ',"exp":'        ||to_char(l_exp, 'FM99999999999999')
         || '}';

  -- 2) Assina (HMAC-SHA256) -> token kbt1h.
  l_key   := utl_encode.base64_decode(utl_raw.cast_to_raw(c_key));
  l_pay   := utl_i18n.string_to_raw(l_json, 'AL32UTF8');   -- bytes UTF-8
  l_mac   := dbms_crypto.mac(l_pay, dbms_crypto.hmac_sh256, l_key);
  l_token := 'kbt1h.'||b64url(l_pay)||'.'||b64url(l_mac);

  -- 3a) EMBED DO WIDGET (regiao "PL/SQL Dynamic Content"):
  htp.p('<script src="'||c_site||'/widget.js" data-key="'||c_widget||'" '
     ||'data-token="'||l_token||'" async></script>');
/*
  -- 3b) LINK para a DOCUMENTACAO (rastreia o acesso do usuario):
  htp.p('<a href="'||c_site||'/docs/'||c_slug||'?kbt='||l_token
     ||'" target="_blank">Abrir documentacao</a>');
*/

  -- 3c) CONECTAR CONTA MICROSOFT (uma vez por usuario).
  --     Reusa o MESMO token, entao a conta fica ligada ao :P_USUARIO real --
  --     sem depender de token emitido a mao, que usa outro par de chaves.
  /*
  htp.p('<a href="'||c_site||'/api/v1/connect/microsoft/start?key='||c_widget
     ||'&track='||l_token||'" target="_blank">Conectar conta Microsoft</a>');
*/
end;


--------------------------------------------------------------------------------
-- CONFERENCIA (depois de salvar a regiao e abrir a pagina do painel)
--
-- 1) O payload e LEGIVEL (assinado, nao cifrado). No console do navegador,
--    confira que `sid` e `exp` estao la:
--
--      JSON.parse(atob(document.querySelector('script[data-token]')
--        .dataset.token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))
--
--    Esperado: os p_* de sempre + "sid" com a sessao do APEX + "exp" com um
--    numero de 10 digitos. Se `exp` sair com pontos, o to_char nao pegou.
--
-- 2) Abra o widget e pergunte algo: a conversa deve sair identificada.
--
-- 3) Deixe passar do tempo de sessao e pergunte de novo: tem que aparecer
--    "Sua sessao no painel expirou" com o botao de atualizar -- e NAO a IA
--    dizendo que nao tem acesso aos seus dados.
--
-- Se o aviso de expirado aparecer logo de cara, os relogios estao fora de
-- sincronia. Compare:
--      select sys_extract_utc(systimestamp) from dual;   -- banco
--      date -u                                           -- servidor da aplicacao
--------------------------------------------------------------------------------
