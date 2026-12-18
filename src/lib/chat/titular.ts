/**
 * O DADO É DE QUEM FOI PEDIDO?
 *
 * Duas vezes em dois dias o agente consultou com a matrícula errada e entregou,
 * bem formatada, a vida funcional de outra pessoa. Na segunda ele anunciou "vou
 * trazer o histórico do TONY OLIVEIRA", os dados voltaram de SIDNEI CARVALHO —
 * e ele apresentou Sidnei, trocando o titular no meio da própria resposta.
 *
 * O retorno TRAZIA o nome. Faltava alguém comparar.
 *
 * Isto é uma checagem de SERVIDOR, não uma regra de prompt: o modelo não precisa
 * obedecer, ele recebe o resultado já marcado como divergente. Regra ajuda;
 * verificação garante.
 *
 * Puro e sem IO.
 */

const CAMPOS_NOME = ["nome", "colaborador", "nome_colaborador", "nome_funcionario", "funcionario", "nome_social"];

/** Sem acento, sem pontuação, minúsculo, espaço único. */
export function normalizarNome(v: unknown): string {
  return String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Palavras que parecem nome mas são cargo, tratamento ou ruído da pergunta. */
const RUIDO = new Set([
  "dr", "dra", "sr", "sra", "doutor", "doutora", "senhor", "senhora",
  "de", "da", "do", "dos", "das", "e", "o", "a", "os", "as",
  "qual", "quais", "como", "quanto", "quantos", "historico", "cargos", "salarios",
  "avaliacoes", "feedbacks", "ferias", "colaborador", "funcionario", "matricula",
  // QA 16/12/2026 (A7): a pergunta chega ao servidor reescrita/expandida e
  // "Situação Rafael Monteiro" virava o nome pedido — nenhum registro tem
  // "situacao" no nome, e a trava acusava divergência com a pessoa CERTA.
  "situacao", "resumo", "dados", "cargo", "centro", "custo", "beneficio", "beneficios", "periodo", "periodos",
  "vencidas", "vencida", "vencidos", "vencido", "saldo", "admissao", "tempo", "casa", "empresa", "filial",
  "me", "traz", "mostre", "liste", "quero", "sim", "nao", "ele", "ela", "sobre", "tem", "esta", "status",
  "programacao", "consulta", "informacoes", "funcionais", "pessoais", "cadastro", "ficha",
]);

/**
 * Nomes citados na pergunta.
 *
 * Heurística deliberadamente ESTREITA: dois ou mais tokens seguidos começando em
 * maiúscula. "Tony Oliveira" entra; "Tony" sozinho não, e é intencional —
 * primeiro nome isolado gera homônimo, e um alarme falso que trava a resposta
 * seria pior que o problema.
 */
export function nomesNaPergunta(texto: string): string[] {
  const achados: string[] = [];
  const rx = /\b([A-ZÀ-Þ][\wÀ-ÿ]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Þ][\wÀ-ÿ]+)+)/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(String(texto ?? ""))) !== null) {
    const n = normalizarNome(m[1]);
    const toks = n.split(" ").filter((t) => !RUIDO.has(t));
    if (toks.length >= 2) achados.push(toks.join(" "));
  }
  return [...new Set(achados)];
}

/** O nome que veio no registro, se houver algum campo de nome. */
export function nomeDoRegistro(linha: unknown): string | null {
  if (!linha || typeof linha !== "object") return null;
  const o = linha as Record<string, unknown>;
  for (const c of CAMPOS_NOME) {
    const v = o[c];
    if (typeof v === "string" && v.trim().length > 2) return normalizarNome(v);
  }
  return null;
}

/** Colhe os nomes de um retorno de ferramenta, seja lista, envelope ou objeto. */
export function nomesNoRetorno(dados: unknown, max = 50): string[] {
  const linhas: unknown[] = Array.isArray(dados)
    ? dados
    : dados && typeof dados === "object"
      ? (() => {
          for (const k of ["items", "itens", "dados", "rows", "registros"]) {
            const v = (dados as Record<string, unknown>)[k];
            if (Array.isArray(v)) return v;
          }
          return [dados];
        })()
      : [];
  const out = new Set<string>();
  for (const l of linhas.slice(0, max)) {
    const n = nomeDoRegistro(l);
    if (n) out.add(n);
  }
  return [...out];
}

/** Um nome contém o outro em tokens? ("tony oliveira" ≈ "tony de oliveira silva") */
function combina(a: string, b: string): boolean {
  const ta = a.split(" ").filter((t) => !RUIDO.has(t));
  const tb = b.split(" ").filter((t) => !RUIDO.has(t));
  if (ta.length === 0 || tb.length === 0) return false;
  const [curto, longo] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  return curto.every((t) => longo.includes(t));
}

export type Divergencia = { pedido: string; veio: string[] };

/** Os textos dos campos que NÃO são nome de pessoa (filial, empresa, cidade…), normalizados, das primeiras linhas. */
function valoresNaoNome(dados: unknown, max = 20): string[] {
  const linhas: unknown[] = Array.isArray(dados)
    ? dados
    : dados && typeof dados === "object"
      ? (() => {
          for (const k of ["items", "itens", "dados", "rows", "registros"]) {
            const v = (dados as Record<string, unknown>)[k];
            if (Array.isArray(v)) return v;
          }
          return [dados];
        })()
      : [];
  const out = new Set<string>();
  for (const l of linhas.slice(0, max)) {
    if (!l || typeof l !== "object") continue;
    for (const [k, v] of Object.entries(l as Record<string, unknown>)) {
      if (CAMPOS_NOME.includes(k.toLowerCase()) || typeof v !== "string" || v.trim().length < 3) continue;
      out.add(normalizarNome(v));
    }
  }
  return [...out];
}

/**
 * Retorna a divergência quando a pergunta nomeou alguém e NENHUM registro é
 * dessa pessoa.
 *
 * `null` (tudo bem) em todos os casos duvidosos: pergunta sem nome, retorno sem
 * campo de nome, retorno vazio. Uma checagem que trava no incerto seria pior que
 * o defeito — a maioria das consultas é legítima e não menciona nome nenhum.
 */
export function conferirTitular(pergunta: string, dados: unknown): Divergencia | null {
  const vieram = nomesNoRetorno(dados);
  if (vieram.length === 0) return null;
  // 18/12/2026 (QA dos traces): 40 disparos, 31 no consultar_sql. Duas fontes de alarme falso:
  //  (1) LISTA — "ativos da filial Porto Alegre" traz dezenas de pessoas; nenhuma se chama "porto alegre". A trava é
  //      para consulta PONTUAL (a matrícula errada devolve 1 a 3 registros); com mais de 5 pessoas não se aplica.
  //  (2) LUGAR / EMPRESA — o "nome" da pergunta aparece em OUTRO campo do retorno (filial, empresa, centro de custo):
  //      é o filtro, não a pessoa.
  if (vieram.length > 5) return null;
  const outrosValores = valoresNaoNome(dados);
  const pedidos = nomesNaPergunta(pergunta).filter((p) => !outrosValores.some((v) => combina(p, v)));
  if (pedidos.length === 0) return null;
  // Basta UM pedido bater: "férias do Tony Oliveira e da Ana Silva" traz os dois.
  const bateu = pedidos.some((p) => vieram.some((v) => combina(p, v)));
  if (bateu) return null;
  return { pedido: pedidos[0]!, veio: vieram.slice(0, 3) };
}

/** O aviso que vai NO RESULTADO — o modelo o lê junto com os dados. */
export function avisoDivergencia(d: Divergencia): string {
  return (
    `ATENÇÃO — TITULAR DIVERGENTE. A pergunta é sobre "${d.pedido}", mas este resultado é de ` +
    `"${d.veio.join('", "')}". A matrícula usada NÃO é da pessoa pedida. ` +
    `NÃO apresente estes dados, NÃO troque o nome da resposta para o que veio aqui. ` +
    `Diga que precisa confirmar a matrícula, busque a pessoa pelo nome no cadastro e refaça a consulta.`
  );
}

/**
 * A CONSULTA É SOBRE OUTRA PESSOA QUE NÃO QUEM ESTÁ PERGUNTANDO?
 *
 * QA de 16/12/2026 (stefanini-dev, turno 5): "resumo da <colaboradora A>: cargo,
 * centro de custo, tempo de casa". A consulta achou a pessoa certa, a de
 * benefícios caiu por tempo, e a resposta saiu com o cargo, o centro de custo e
 * a admissão do PRÓPRIO usuário logado — que estavam no prompt, no bloco "DADOS
 * DO USUÁRIO". O modelo preencheu as lacunas com o único cargo que tinha à mão.
 *
 * Regra de prompt não fecha isso; tirar o dado de lá fecha. Esta função decide
 * QUANDO tirar. Dois sinais, os dois baratos e sem modelo:
 *
 *  1. a PERGUNTA nomeia alguém (2+ palavras em maiúscula) que não é o usuário,
 *     ou cita uma matrícula diferente da dele;
 *  2. o RETORNO de uma consulta pontual (até 5 pessoas) não traz o usuário.
 *
 * O segundo existe porque a pessoa digita em minúsculas ("resumo da juliana
 * silva") e o primeiro não vê.
 */
export type QuemPergunta = { nome?: string | null; matricula?: string | null };

/** Palavras que aparecem capitalizadas em pergunta de RH e não são nome de gente. */
const TERMOS_RH = new Set(
  ("banco horas vale transporte refeicao alimentacao plano saude odontologico seguro vida ferias folha ponto " +
    "beneficio beneficios departamento pessoal recursos humanos portal gestor empresa filial centro custo " +
    "holerite contracheque informe rendimentos decimo terceiro salario adiantamento").split(" "),
);

const RX_MATRICULA = /matr[ií]cula\s*(?:n[ºo°.]?\s*)?(\d{1,10})\b/gi;

export function perguntaSobreOutraPessoa(pergunta: string, usuario: QuemPergunta): boolean {
  const meuNome = normalizarNome(usuario.nome ?? "");
  // Revisão de 16/12: "Banco de Horas", "Vale Transporte", "meu cargo na
  // Stefanini Brasil" também são duas palavras em maiúscula. Nome só conta
  // quando vem como POSSE de alguém ("da Juliana Prado", "do Rafael Monteiro"),
  // não é termo de RH e a pergunta não está na primeira pessoa.
  const primeiraPessoa = /\b(meu|minha|meus|minhas|eu|mim|comigo)\b/i.test(String(pergunta ?? ""));
  if (!primeiraPessoa) {
    const rx = /\b(?:d[aeo]s?|colaborador[a]?|funcion[aá]ri[oa]|sobre)\s+([A-ZÀ-Þ][\wÀ-ÿ]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Þ][\wÀ-ÿ]+)+)/g;
    for (const m of String(pergunta ?? "").matchAll(rx)) {
      const n = normalizarNome(m[1]).split(" ").filter((t) => !RUIDO.has(t));
      if (n.length < 2 || n.some((t) => TERMOS_RH.has(t))) continue;
      if (!meuNome || !combina(n.join(" "), meuNome)) return true;
    }
  }
  const minha = String(usuario.matricula ?? "").replace(/^0+/, "");
  for (const m of String(pergunta ?? "").matchAll(RX_MATRICULA)) {
    const citada = (m[1] ?? "").replace(/^0+/, "");
    if (citada && citada !== minha) return true;
  }
  return false;
}

/** Linhas de uma consulta PONTUAL (até 5 nomes) que não incluem quem pergunta. */
export function dadosSaoDeOutraPessoa(linhas: unknown, usuario: QuemPergunta): boolean {
  const meuNome = normalizarNome(usuario.nome ?? "");
  if (!meuNome) return false;
  const vieram = nomesNoRetorno(linhas, 6);
  if (vieram.length === 0 || vieram.length > 5) return false;
  return !vieram.some((v) => combina(v, meuNome));
}
