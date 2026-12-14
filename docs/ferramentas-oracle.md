# Ferramentas Oracle (conexão direta com o banco do cliente)

Estado em 14/12/2026: código pronto e testado com driver simulado; **nenhuma base tem conexão Oracle
cadastrada ainda**. Piloto previsto: STEFANINI de homologação.

## Decisões do Igor (14/12/2026)

- Sem camada de controle de acesso no piloto (nada de grant restrito, pacote-fachada ou recorte por painel).
- A conexão usa `usuario.seta_user` em toda chamada e **pode executar procedures e gravar**.
- Ferramenta que grava pede o "sim" do usuário antes de executar.
- Antes de liberar em produção, reabrir com ele o escopo por pessoa (salário, banco, CPF).

## Como funciona

| Peça | Onde |
|---|---|
| Credencial `oracle` por base (endereço, usuário, senha, dono, prelúdio) | Integrações → base → credencial. Senha cifrada como as demais |
| Ferramenta com destino **Oracle** | Integrações → ferramenta → Endpoint: Oracle |
| Validação da chamada e montagem do resultado (puro) | `src/lib/integrations/oracle-call.ts` |
| Execução (pool, sessão, commit/rollback) | `src/lib/integrations/oracle-exec.ts` |
| Desvio no executor | `executeTool`: credencial `oracle` vai para `executarOracle` |
| Credencial da base para a ferramenta | `resolve.ts`, `credencialOracleDaBase` |

Cada chamada, numa conexão do pool exclusivo da credencial:

1. `alter session set current_schema` (se a credencial define o dono);
2. prelúdio, padrão `begin usuario.seta_user(:usuario); end;`, com a identidade do **token**
   (binds: `:usuario`, `:empresa`, `:matricula`, `:perfil`, `:painel`, `:base`);
3. a chamada cadastrada, com os valores do modelo **como bind**;
4. `COMMIT` no sucesso, `ROLLBACK` no erro;
5. `dbms_session.reset_package` e devolução ao pool; conexão com erro é descartada.

## Cadastrar uma ferramenta

- **Efeito**: Consulta (GET) ou Grava (POST). Grava recebe o guard `confirmation` automaticamente;
  outro guard que não seja de confirmação é recusado.
- **Chamada PL/SQL**: um comando só, sem `;` e sem comentário.
  - `PKG_CHATBOT.PRC_X(:p_empresa, :p_matricula, :cur_resultado)`
  - `:retorno := PKG_AI.FNCT_GERAR_CSV_IR(:p_competencia)`
- **Binds**: com o nome de um parâmetro cadastrado = entrada; os demais = saída.
  Saída que começa com `cur` ou termina em `_cursor`/`_cur` é `SYS_REFCURSOR` (lista, até 500 linhas,
  com aviso quando há mais). As outras voltam como texto; JSON chega interpretado.
- Parâmetros com origem `identidade` (matrícula, empresa) funcionam como nas ferramentas HTTP. O `local`
  não importa.

## Antes do piloto

1. Igor cadastra na STEFANINI de homologação a credencial Oracle (ele digita a senha; nunca passa pelo chat).
2. Testar a rede do servidor do chat até a porta do banco.
3. Cadastrar 1 ferramenta de consulta e usar o botão **Testar** da ferramenta.
4. Medir: mesma pergunta pelo ORDS e pela conexão direta, e `npm run eval:tools`.
