-- SQL DA NATI: consultas prontas do app 200 (16/12/2026, pedido do Igor: "disponibilize todas as consultas
-- que existem no portal do operador ... menus consultas, requisições, estrutura").
--
-- 40 relatórios (32 páginas) extraídos da exportação do app 200 e carregados em IA_<BASE>.IA_CONSULTAS,
-- com os objetos que usam liberados no IA_<BASE> com o mesmo filtro de acesso (natcorp-sistema/portal/
-- oracle/ia/sql-livre/app200). O executor preenche sozinho os itens de identidade (:P_USUARIO, :P_PAINEL)
-- e a IA informa só os filtros da página (:P25_EMPRESA...); item não informado = filtro desligado.
--
-- Idempotente (marcador "[prontas]"). Reversão: supabase/reverts/20261216200000_sql_nati_consultas_prontas.revert.sql

update public.ai_tools
set params = params || '[{"nome":"consultas","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,
                          "descricao":"S = lista as consultas prontas do Portal do Operador (id, tela, filtros)."},
                         {"nome":"consulta","tipo":"string","local":"query","origem":"modelo","obrigatorio":false,
                          "descricao":"Id de uma consulta pronta: devolve o SQL dela e os filtros que aceita."}]'::jsonb,
    description = description || ' [prontas] Com consultas=S lista as CONSULTAS PRONTAS do Portal do Operador ' ||
      '(as mesmas telas de Consultas, Requisições e Estrutura do sistema); com consulta=<id> devolve o SQL daquela tela.'
where key = 'sql_catalogo' and description not like '%[prontas]%';

update public.ai_tools
set params = params || '[{"nome":"parametros","tipo":"string","local":"body","origem":"modelo","obrigatorio":false,
                          "descricao":"JSON com os filtros de uma consulta pronta, pelo nome do item da página (ex.: {\"P25_EMPRESA\":\"43\",\"P25_DATA_INI\":\"01/12/2026\",\"P25_DATA_FIM\":\"31/12/2026\"}). Não informe usuário, painel, empresa ou matrícula de quem pergunta: o servidor preenche."}]'::jsonb,
    description = description || ' [prontas] CONSULTAS PRONTAS: quando a pergunta corresponde a uma tela do Portal ' ||
      'do Operador (afastamentos, férias, informações funcionais, aniversariantes, benefícios, requisições, ' ||
      'cursos, headcount...), prefira o SQL da própria tela: sql_catalogo com consultas=S para achar o id, ' ||
      'consulta=<id> para pegar o SQL, e envie aqui o SQL como veio (pode tirar colunas de foto/HTML) com os ' ||
      'filtros em `parametros`. Datas nos filtros no formato DD/MM/AAAA.'
where key = 'consultar_sql' and description not like '%[prontas]%';
