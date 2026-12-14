/**
 * AS PALAVRAS TÉCNICAS DA ÁREA DE IA, explicadas uma vez.
 *
 * Decisão do dono (16/10/2026): a tela fala a língua do dia a dia e mostra o
 * termo técnico pequeno ao lado, com uma explicação de uma frase a um toque.
 * O termo não some porque é ele que aparece na fatura do provedor e na
 * conversa com o suporte; quem lê "texto processado" precisa conseguir achar
 * "tokens" quando for conferir.
 *
 * Um lugar só para o texto da explicação: a mesma palavra explicada de dois
 * jeitos em duas abas faz a pessoa achar que são duas coisas.
 */
export const GLOSSARIO = {
  tokens:
    "Pedacinhos de texto que a IA lê e escreve. As empresas de IA cobram pela quantidade de tokens: uma palavra costuma virar um ou mais tokens.",
  provedor:
    "A empresa que fornece a inteligência artificial, como Google (Gemini), OpenAI (GPT), Anthropic (Claude) ou Maritaca (Sabiá). Cada uma cobra pelo uso.",
  modelo:
    "A versão da IA de um provedor. Modelos maiores costumam acertar mais e custar mais; os menores são mais rápidos e baratos.",
  chave:
    "Uma senha que o provedor entrega para a Natcorp usar a IA dele. Fica guardada em segredo e nunca aparece na tela depois de salva.",
  chamada:
    "Cada vez que o sistema pede algo à IA. Uma pergunta no chat pode gerar várias chamadas.",
  embedding:
    "Uma forma de transformar texto em números para a busca achar assuntos parecidos, mesmo com palavras diferentes.",
  cache:
    "Texto que a IA já leu e reaproveita. O provedor cobra menos por ele, por isso o cache baixa o custo.",
  milhao:
    "Os preços das empresas de IA são dados para cada 1 milhão de tokens. É a unidade da tabela de preços delas.",
  contingencia:
    "O modelo que entra quando o crédito do cliente acaba. Em geral é um modelo mais barato, para o atendimento não parar.",
  reserva:
    "O modelo que responde quando o provedor principal falha (fora do ar, sem crédito, chave errada). Funciona melhor em OUTRO provedor.",
  prompt:
    "O texto de instrução que diz à IA como trabalhar em cada tarefa. Mudar um prompt muda o comportamento da IA.",
  ocr:
    "Leitura de documentos: a IA lê um arquivo ou foto (RG, CNH, atestado) e devolve o texto escrito nele.",
  dolar:
    "As empresas de IA cobram em dólar americano (US$). O valor em reais usa a cotação do dia e serve só como referência.",
} as const;

export type TermoGlossario = keyof typeof GLOSSARIO;
