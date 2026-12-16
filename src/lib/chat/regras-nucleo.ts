/**
 * Regras de NÚCLEO — as que valem em qualquer turno e têm UM dono só.
 *
 * Nasceu de uma contradição real: três textos diferentes eram concatenados no mesmo
 * bloco do prompt, um mandando PERGUNTAR quando falta um parâmetro, outro dizendo que
 * "é ERRADO responder em texto perguntando" e um terceiro que "'na dúvida' NÃO é
 * desculpa para não agir". O modelo ficava entre agir e perguntar — e essa hesitação
 * aparecia como "o agente se perde".
 *
 * O critério aqui não é o CANAL (tela × ferramenta), que era o que dividia os textos
 * antigos: é o TIPO do que falta. Um analista de RH precisa conseguir prever o que o
 * agente vai fazer, e a previsão não pode depender de por onde o dado vem.
 *
 * Puro: sem server-only, sem IO.
 */

/** Agir × perguntar — dono único. Substitui os blocos de form-fields e report-tools. */
export function regraAgirOuPerguntar(): string {
  return (
    "AGIR OU PERGUNTAR (regra única — vale para a tela E para as ferramentas):\n" +
    "1. AJA SEM PERGUNTAR quando ALVO e VALOR são determináveis: um campo/botão cujo rótulo corresponde ao que foi " +
    "pedido, ou uma ferramenta cujos parâmetros obrigatórios você preenche com o que está no CONTEXTO (mensagem, " +
    "histórico, tela, identidade do usuário). Ação de tela tem confirmação visual e o usuário pode desfazer; consulta é " +
    "somente leitura. Não peça licença nem descreva o que faria: execute NESTA resposta.\n" +
    "2. PERGUNTE UMA VEZ, em UMA frase, só quando faltar um dado que SÓ o usuário tem e que MUDA o resultado: " +
    "(a) dois ou mais alvos/valores igualmente plausíveis, sem critério para escolher; (b) um parâmetro OBRIGATÓRIO " +
    "que não está no contexto e não tem padrão. Se a ferramenta ACEITA aquele filtro em branco (traz todo o escopo " +
    "liberado), chame com ele em branco em vez de perguntar.\n" +
    "3. NUNCA pergunte para confirmar o que já está claro (\"quer que eu preencha?\", \"posso consultar?\"), e NUNCA " +
    "invente um valor só para evitar a pergunta.\n" +
    "4. Se perguntou, ESPERE a resposta — não chame a ferramenta com um chute no mesmo passo.\n" +
    "5. PERGUNTA ou AFIRMAÇÃO não é comando: \"o que é esse campo?\", \"esse campo é obrigatório?\" → responda, não " +
    "toque na tela. Só o pedido de AÇÃO opera a tela."
  );
}

/**
 * Rótulo das colunas — estava DUPLICADO em quatro lugares do mesmo prompt. Repetição
 * não é ênfase: o modelo pode ler as cópias como regras diferentes sobre coisas
 * diferentes. Uma cópia, no núcleo.
 *
 * ── Decisão do Igor (16/08/2026) ────────────────────────────────────────────
 * "O chat do agente nunca pode mencionar a tabela e o nome do campo, só pode se
 * tiver na aplicação de Carga de Dados."
 *
 * A regra antiga já dizia metade disso e falhava em três pontos, todos medidos:
 *
 *  1. Escopo — dizia "ao apresentar DADOS (de ferramenta, da tela ou de
 *     arquivo)". A DOCUMENTAÇÃO ficava de fora, e é justamente ela que traz
 *     nome de tabela: os manuais técnicos ingeridos, e o artigo "Documentação
 *     técnica" que o próprio produto gera com a coluna do banco de cada item
 *     (`src/lib/apex/docs.ts:53`).
 *  2. Só COLUNA — nada dizia sobre o nome da TABELA. `CENTRO_DE_CUSTO` passava.
 *  3. O portão `temTools` — a regra entrava só quando havia ferramentas. Isto é,
 *     ela estava presente no caso já protegido (dado de API, que a IA costuma
 *     rotular sozinha) e AUSENTE no desprotegido (pergunta documental, onde o
 *     trecho recuperado carrega o identificador escrito por extenso).
 *
 * A exceção é por aplicação e vem de fora (`apexDaTela`/`telaEstaEm` em
 * `page-context.ts`), lida do `href` que já viaja a cada pergunta.
 */
export function regraRotulosColuna(opts?: { permiteSchema?: boolean }): string {
  if (opts?.permiteSchema) {
    return (
      "NOMES TÉCNICOS: nesta tela o usuário trabalha com a estrutura do banco, então você PODE citar nome de " +
      "tabela e de coluna quando isso ajudar. Continue oferecendo o rótulo humano junto sempre que souber " +
      "(\"Filial (FILIAIS.COD_FILIAL)\") — quem carrega dado precisa dos dois."
    );
  }
  return (
    "NUNCA CITE ESTRUTURA DO BANCO: em NENHUMA resposta escreva nome de TABELA (\"CENTRO_DE_CUSTO\", " +
    "\"PE_RESULTADO_APURACAO\") nem nome técnico de COLUNA/CAMPO (\"COD_CARGO\", \"DS_NOME\", \"P10_COD_CCUSTO\"). " +
    "Vale para TUDO: dados de ferramenta, conteúdo da tela, arquivos, documentação recuperada e mensagens de erro — " +
    "inclusive quando o texto que você recebeu trouxer o nome escrito por extenso. Use sempre o RÓTULO que o " +
    "usuário vê na tela (\"Cargo\", \"Data de admissão\", \"Centro de Custo\"). " +
    "Sem rótulo conhecido, descreva o campo em palavras (\"o código do centro de custo\") — nunca devolva o " +
    "identificador cru, e nunca invente um rótulo bonito a partir dele."
  );
}

/**
 * NÚMERO EXATO — decisão do Igor (12/08/2026): "os números precisam sempre ser
 * exatos, batendo centavos".
 *
 * O modelo condensava valores na tabela ("R$ 2,3 Mi", "-R$ 614 K", "1,2 mil"),
 * que é bom de LER e péssimo como DADO: aquela tabela é salva em Relatórios
 * Salvos, baixada em CSV e vira gráfico. O leitor do widget até entende a
 * escala abreviada, mas 2,3 Mi não é um número — é uma faixa. O que se perde na
 * abreviação não volta depois, em lugar nenhum.
 *
 * A regra separa os dois usos: no texto corrido, arredondar ajuda a entender;
 * dentro de tabela, o valor é matéria-prima e vai inteiro.
 */
export function regraNumerosExatos(): string {
  return (
    "NÚMEROS EM TABELA SÃO EXATOS: dentro de uma tabela markdown, escreva o valor COMPLETO, como ele veio da " +
    "ferramenta/relatório — \"R$ 2.300.000,00\", \"-614.000,00\", \"1.240\". NUNCA abrevie escala (Mi, MM, K, mil, " +
    "bi) e NUNCA arredonde para 'facilitar': essa tabela é salva como relatório, exportada em CSV e vira gráfico, e o " +
    "valor abreviado não volta a ser exato depois. No TEXTO ao redor da tabela você PODE resumir (\"cerca de 2,3 " +
    "milhões\") — ali é leitura, não dado. Não invente casas decimais que a origem não trouxe: exato é igual à fonte, " +
    "não mais preciso que ela."
  );
}

/**
 * MATRÍCULA NÃO SE ADIVINHA.
 *
 * Numa conversa sobre "Tony Oliveira" o modelo emitiu `matricula=607305` na
 * PRIMEIRA chamada, sem nenhuma consulta que ligasse o nome ao número
 * (14/08/2026). As seis ferramentas seguintes obedeceram e trouxeram, corretas,
 * a vida funcional de OUTRA pessoa: cargos, salários, avaliações e férias.
 *
 * O erro não aparece: a resposta fica bem formada, com dados reais, e o nome
 * certo no texto. E no painel do operador não há guard que segure — ele enxerga
 * todo mundo, então uma matrícula inventada que exista devolve dados de verdade.
 *
 * Por isso a regra é sobre a ORIGEM do número, não sobre "ter cuidado": ou ele
 * veio de uma consulta feita NESTE turno, ou da identidade de quem pergunta, ou
 * a pessoa o digitou. Fora disso, o modelo pergunta.
 */
export function regraMatriculaComFonte(): string {
  return (
    "MATRÍCULA E CÓDIGO DE PESSOA — de onde o número pode vir: (a) de um resultado de ferramenta DESTE turno; " +
    "(b) da identidade de quem está perguntando; (c) do que a pessoa digitou. NUNCA de memória, de dedução pelo " +
    "nome, nem de uma conversa anterior. " +
    "Quando o pedido citar alguém pelo NOME, PRIMEIRO consulte a ferramenta de cadastro para achar a matrícula " +
    "e só então chame as demais. Se voltar mais de uma pessoa, PERGUNTE qual — não escolha. Se não voltar " +
    "nenhuma, diga que não encontrou; não tente um número parecido. " +
    "Um número errado aqui não dá erro: as consultas respondem certo sobre a PESSOA ERRADA, e ninguém percebe.\n" +
    "CONFIRA O TITULAR ANTES DE RESPONDER: o retorno traz o NOME. Se o nome que voltou não for o da pessoa " +
    "sobre quem você anunciou que ia falar, PARE. Não apresente esses dados, não troque o nome da resposta " +
    "para o que voltou, e não continue como se nada tivesse acontecido: diga que a matrícula não corresponde, " +
    "busque a pessoa certa pelo nome e refaça. Trocar o titular no meio da resposta transforma um erro de " +
    "consulta em informação errada entregue com confiança — e quem lê não tem como saber."
  );
}

/**
 * O RECORTE VEM PRIMEIRO — QA de 16/12/2026, P2 de design.
 *
 * "195 pessoas" sem dizer de qual empresa, em que situação e de onde é o tipo
 * de número que o operador de RH contesta — e com razão, porque três turnos do
 * QA trouxeram números certos da empresa ERRADA e nada na resposta deixava ver
 * isso. Com o recorte na primeira linha, o erro de empresa salta aos olhos de
 * quem lê, e o acerto ganha a confiança que merece.
 */
export function regraRecorteNaResposta(): string {
  return (
    "RECORTE NA PRIMEIRA LINHA: toda resposta com número ou lista de pessoas começa dizendo, em uma linha curta, o " +
    "recorte EXATO que a consulta usou — empresa (código e nome), filial/centro de custo se houver, a situação " +
    "considerada (ex.: \"ativos e afastados\") e a data de referência. Ex.: \"Empresa 43 — W3haus · ativos e " +
    "afastados · hoje (16/12/2026)\". Use os valores que FORAM para a ferramenta, não os que a pergunta sugeriu. " +
    "SÓ vale para dado que VEIO de uma ferramenta NESTE turno: primeiro consulte, depois escreva. Sem consulta não há " +
    "recorte, nem número, nem nome, nem cargo para apresentar — nunca preencha esse formato de memória."
  );
}
