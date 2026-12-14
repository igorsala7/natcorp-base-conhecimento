"use client";

import { useState } from "react";
import { CircleCheck, CircleDashed, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { controlClass } from "@/components/ui/input";
import { sectionTitleClass } from "@/components/ui/page-shell";
import {
  PURPOSES,
  PURPOSE_GROUPS,
  RESERVA_APLICAVEL,
  enxergaImagem,
  modelosDe,
  processaNoBrasil,
  suportaFinalidade,
  type ProviderKind,
  type Purpose,
} from "@/lib/ai/catalog";
import { assignPurpose, testPurpose } from "../actions";
import { Termo } from "../_componentes/termo";
import { useAcao } from "../_componentes/use-acao";
import type { TarefaIa } from "../_componentes/dados";

type Conta = { id: string; name: string; kind: string; active: boolean };

/**
 * Uma frase por grupo, dizendo PARA QUEM aquela IA trabalha. O nome do grupo
 * sozinho ("Busca") não diz a quem a tarefa serve, e é isso que decide quanto
 * cuidado a troca merece: mexer no Atendimento muda o que o cliente lê.
 */
const SOBRE_O_GRUPO: Record<string, string> = {
  atendimento: "O que os clientes usam: o chat do portal e o widget dentro do sistema deles. Estas tarefas gastam o crédito do cliente.",
  busca: "O que ajuda o chat a achar a resposta certa na documentação.",
  documentos: "Importar manuais e ler os documentos que as pessoas enviam.",
  editor: "A ajuda da IA para quem escreve a documentação.",
  midia: "Transformar áudio em texto.",
};

/**
 * O que cada tarefa faz, em palavras de quem não é técnico. O `desc` do
 * catálogo continua sendo a referência da equipe (fala de RAG, loop, visão);
 * aqui fica o que a pessoa precisa saber para escolher, com a dica prática
 * no fim. Tarefa nova sem frase aqui cai no texto do catálogo.
 */
const EM_PALAVRAS_SIMPLES: Partial<Record<Purpose, string>> = {
  chat: "Responde às perguntas no chat do portal e no widget.",
  chat_ferramentas:
    "Entra quando o chat precisa buscar dados nos sistemas do cliente, como folha, férias ou cadastro. Funciona melhor com um modelo mais forte, porque os modelos rápidos se perdem nessas consultas. Se ficar vazio, usa o modelo do Chat.",
  report_analysis:
    "Analisa o relatório que está aberto na tela do cliente. Pode ser um modelo mais forte, para análises melhores, ou mais barato, para gastar menos. Se ficar vazio, usa o modelo do Chat.",
  query_rewrite:
    "Antes de procurar na documentação, reescreve a pergunta com as palavras que os manuais usam. Roda em toda pergunta, por isso o ideal é um modelo rápido e barato. Se ficar vazio, usa o modelo do Chat.",
  embedding:
    "Transforma os textos da documentação em um formato que permite a busca por assunto. Trocar o modelo obriga a refazer o índice de toda a documentação.",
  import_structure:
    "Lê o arquivo importado e monta a lista de capítulos e artigos. Para ler PDF, precisa de um modelo que enxergue imagens.",
  import_layout: "Escreve o conteúdo de cada artigo importado, já organizado em blocos.",
  editor_text: "No editor, corrige, resume, aumenta ou muda o tom do texto. Se ficar vazio, usa a conta do Chat.",
  editor_generate: "No editor, cria um artigo novo a partir de um tema, e também perguntas frequentes e resumos. Se ficar vazio, usa a conta do Chat.",
  transcricao: "Transforma em texto a fala gravada pela extensão do navegador. Só funciona com a OpenAI.",
  ocr: "Lê documentos enviados em PDF ou foto, como RG, CPF ou comprovante, e devolve o texto. Por segurança, não usa o modelo do Chat: o documento só vai para a conta escolhida aqui.",
};

/**
 * Tarefas pagas pelo CRÉDITO DO CLIENTE. Importação, editor e embeddings rodam
 * a mando da Natcorp e não dependem do saldo de ninguém: oferecer contingência
 * ali seria um campo que nunca entra em jogo, e quem o preenchesse concluiria
 * que configurou algo.
 */
const SEM_CREDITO_APLICAVEL = new Set<string>(["chat", "chat_ferramentas", "report_analysis", "query_rewrite"]);

export function TarefasView({
  base,
  contas,
  tarefas,
  padrao,
  nomesContas,
}: {
  base: string;
  contas: Conta[];
  tarefas: TarefaIa[];
  /** Com um cliente escolhido: o que ele herda do padrão, para a tela dizer. */
  padrao: TarefaIa[];
  nomesContas: Record<string, string>;
}) {
  return (
    <div className="space-y-10">
      {PURPOSE_GROUPS.map((g) => (
        <section key={g.key} aria-labelledby={`grupo-${g.key}`} className="space-y-3">
          <div className="space-y-0.5">
            <h2 id={`grupo-${g.key}`} className="text-base font-semibold tracking-tight text-text">
              {g.label}
            </h2>
            <p className="max-w-[68ch] text-sm text-text-muted">{SOBRE_O_GRUPO[g.key]}</p>
          </div>
          <div className="space-y-3">
            {PURPOSES.filter((p) => p.grupo === g.key).map((p) => (
              <CartaoTarefa
                key={`${base}:${p.key}`}
                purpose={p.key}
                label={p.label}
                desc={EM_PALAVRAS_SIMPLES[p.key] ?? p.desc}
                contas={contas}
                atual={tarefas.find((t) => t.purpose === p.key)}
                herdada={padrao.find((t) => t.purpose === p.key)}
                nomesContas={nomesContas}
                base={base}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** "Maritaca produção · sabia-4" — o que está valendo, em uma linha. */
function emUso(t: TarefaIa | undefined, nomes: Record<string, string>) {
  return t ? `${nomes[t.provider_id] ?? "Conta removida"} · ${t.model}` : null;
}

function CartaoTarefa({
  purpose,
  label,
  desc,
  contas,
  atual,
  herdada,
  nomesContas,
  base,
}: {
  purpose: Purpose;
  label: string;
  desc: string;
  contas: Conta[];
  atual?: TarefaIa;
  herdada?: TarefaIa;
  nomesContas: Record<string, string>;
  base: string;
}) {
  const { pendente, rodar } = useAcao();
  const [contaId, setContaId] = useState(atual?.provider_id ?? "");
  const [modelo, setModelo] = useState(atual?.model ?? "");
  const [scConta, setScConta] = useState(atual?.provider_sem_credito ?? "");
  const [scModelo, setScModelo] = useState(atual?.model_sem_credito ?? "");
  const [rsConta, setRsConta] = useState(atual?.provider_reserva ?? "");
  const [rsModelo, setRsModelo] = useState(atual?.model_reserva ?? "");

  // Embedding não roda em qualquer provedor (a Anthropic não tem essa API): a
  // lista só oferece conta que atende a tarefa, e o servidor recusa o resto.
  const elegiveis = contas.filter((c) => c.active && suportaFinalidade(c.kind as ProviderKind, purpose));
  const kindDe = (id: string) => elegiveis.find((c) => c.id === id)?.kind as ProviderKind | undefined;
  const sugestoes = (id: string) => {
    const k = kindDe(id);
    return k ? modelosDe(k, purpose) : [];
  };
  const opcoesConta = (vazio: string) => [
    { value: "", label: vazio },
    ...elegiveis.map((c) => ({ value: c.id, label: c.name })),
  ];

  const escolhida = kindDe(contaId);
  const valendo = emUso(atual, nomesContas);
  const valendoHerdado = emUso(herdada, nomesContas);

  return (
    <div className="rounded-xl border border-border bg-surface p-4 shadow-1">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 basis-72 grow">
          <h3 className="text-sm font-semibold text-text">{label}</h3>
          <p className="text-sm text-text-muted">{desc}</p>
        </div>
        {/* O ESTADO em palavras, antes dos campos: quem só quer conferir lê
            esta linha e segue, sem precisar decifrar três selects. */}
        {valendo ? (
          <Badge tone="success">
            <CircleCheck className="size-3.5" aria-hidden="true" /> Em uso: {valendo}
          </Badge>
        ) : base ? (
          <Badge tone="neutral">
            <CircleDashed className="size-3.5" aria-hidden="true" />
            {valendoHerdado ? `Segue o padrão: ${valendoHerdado}` : "Segue o padrão"}
          </Badge>
        ) : (
          <Badge tone="neutral">
            <CircleDashed className="size-3.5" aria-hidden="true" />
            {purpose === "ocr" ? "Desligada" : "Usa a configuração do servidor"}
          </Badge>
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Conta de IA" termo="provedor" htmlFor={`conta-${purpose}`}>
          <Select
            id={`conta-${purpose}`}
            className={`${controlClass} h-10 w-full`}
            value={contaId}
            onChange={(v) => {
              setContaId(v);
              setModelo("");
            }}
            options={opcoesConta(
              base ? "Seguir o padrão de todos os clientes" : purpose === "ocr" ? "Desligada (sem leitura de documentos)" : "Usar a configuração do servidor",
            )}
          />
        </Campo>
        {contaId ? (
          <Campo rotulo="Modelo" termo="modelo" htmlFor={`modelo-${purpose}`}>
            <ModeloInput id={`modelo-${purpose}`} valor={modelo} onChange={setModelo} sugestoes={sugestoes(contaId)} placeholder="Escolha ou digite o modelo" />
          </Campo>
        ) : null}
      </div>

      {/* OCR lida com documento pessoal (e atestado, dado sensível). A escolha
          do provedor é livre por decisão do dono; o que a tela não pode é
          deixar a escolha às cegas: ONDE o documento é processado e O QUE o
          motor consegue julgar. */}
      {purpose === "ocr" && escolhida && modelo.trim() ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          {processaNoBrasil(escolhida, modelo) ? (
            <Badge tone="success">Processado 100% no Brasil</Badge>
          ) : (
            <Badge tone="warning">Processado fora do Brasil</Badge>
          )}
          {enxergaImagem(escolhida) ? (
            <Badge tone="info">Lê a imagem do documento</Badge>
          ) : (
            <Badge tone="neutral">Só lê o texto: não avalia foto nem montagem</Badge>
          )}
          {!processaNoBrasil(escolhida, modelo) ? (
            <span className="text-text-muted">Para RG, CPF, CNH e atestado, prefira um modelo Maritaca terminado em -br-sp.</span>
          ) : null}
        </div>
      ) : null}

      {contaId && SEM_CREDITO_APLICAVEL.has(purpose) ? (
        <Bloco
          titulo={<Termo termo="contingencia" rotulo="contingência">Quando o crédito do cliente acabar</Termo>}
          texto="O atendimento continua, com todas as ferramentas, usando este modelo até o saldo voltar. Em branco, segue no modelo de cima e só o custo muda."
        >
          <Campo rotulo="Conta" htmlFor={`sc-conta-${purpose}`}>
            <Select
              id={`sc-conta-${purpose}`}
              className={`${controlClass} h-10 w-full`}
              value={scConta}
              onChange={(v) => {
                setScConta(v);
                setScModelo("");
              }}
              options={opcoesConta("Sem modelo para esse caso")}
            />
          </Campo>
          {scConta ? (
            <Campo rotulo="Modelo" htmlFor={`sc-modelo-${purpose}`}>
              <ModeloInput id={`sc-modelo-${purpose}`} valor={scModelo} onChange={setScModelo} sugestoes={sugestoes(scConta)} placeholder="Um modelo mais barato" />
            </Campo>
          ) : null}
        </Bloco>
      ) : null}

      {/* Fica logo abaixo da contingência porque as duas respondem "e se der
          errado?", mas a pergunta é outra: aqui é o PROVEDOR que não atendeu,
          não o saldo do cliente. Fora de embedding, OCR e transcrição. */}
      {contaId && RESERVA_APLICAVEL.has(purpose) ? (
        <Bloco
          titulo={<Termo termo="reserva">Se a conta principal falhar</Termo>}
          texto="Se o provedor estiver fora do ar, sem crédito ou com a chave errada, a mesma pergunta é refeita neste modelo e a pessoa recebe a resposta normalmente."
        >
          <Campo rotulo="Conta" htmlFor={`rs-conta-${purpose}`}>
            <Select
              id={`rs-conta-${purpose}`}
              className={`${controlClass} h-10 w-full`}
              value={rsConta}
              onChange={(v) => {
                setRsConta(v);
                setRsModelo("");
              }}
              options={opcoesConta("Sem reserva")}
            />
          </Campo>
          {rsConta ? (
            <Campo rotulo="Modelo" htmlFor={`rs-modelo-${purpose}`}>
              <ModeloInput id={`rs-modelo-${purpose}`} valor={rsModelo} onChange={setRsModelo} sugestoes={sugestoes(rsConta)} placeholder="Modelo de reserva" />
            </Campo>
          ) : null}
          {rsConta && rsConta === contaId ? (
            <p className="text-sm text-warning sm:col-span-2">
              É a mesma conta de cima. Ela só ajuda se o modelo for descontinuado; não ajuda se o provedor cair ou ficar sem crédito. Prefira outra empresa.
            </p>
          ) : null}
        </Bloco>
      ) : null}

      {/* AÇÕES NO PÉ: `Salvar` grava o cartão INTEIRO (modelo, contingência e
          reserva). Na linha dos campos, quem preenchia a contingência chegava
          ao fim do bloco sem achar botão e concluía que faltava um. */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <Button
          size="sm"
          disabled={pendente}
          onClick={() =>
            rodar(() =>
              assignPurpose(
                purpose,
                contaId || null,
                modelo,
                base,
                { providerId: scConta || null, model: scModelo },
                { providerId: rsConta || null, model: rsModelo },
              ),
            )
          }
        >
          {pendente ? "Salvando…" : "Salvar"}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={pendente}
          onClick={() => rodar(() => testPurpose(purpose))}
        >
          <Zap className="size-4" aria-hidden="true" /> Testar agora
        </Button>
        <span className="text-sm text-text-muted">O teste faz uma pergunta real à IA com o que já está salvo.</span>
      </div>
    </div>
  );
}

function Campo({
  rotulo,
  termo,
  htmlFor,
  children,
}: {
  rotulo: string;
  termo?: "provedor" | "modelo";
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-sm font-medium text-text">
        <label htmlFor={htmlFor}>{rotulo}</label>
        {termo ? (
          <>
            {" "}
            <Termo termo={termo} />
          </>
        ) : null}
      </span>
      {children}
    </div>
  );
}

function Bloco({ titulo, texto, children }: { titulo: React.ReactNode; texto: string; children: React.ReactNode }) {
  return (
    <div className="mt-4 border-t border-border pt-4">
      <h4 className={sectionTitleClass}>{titulo}</h4>
      <p className="mt-0.5 max-w-[68ch] text-sm text-text-muted">{texto}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">{children}</div>
    </div>
  );
}

/** Campo livre com sugestões: o catálogo sugere, mas modelo novo sai antes do catálogo. */
function ModeloInput({
  id,
  valor,
  onChange,
  sugestoes,
  placeholder,
}: {
  id: string;
  valor: string;
  onChange: (v: string) => void;
  sugestoes: string[];
  placeholder: string;
}) {
  return (
    <>
      <input
        id={id}
        list={`${id}-lista`}
        className={`${controlClass} h-10 w-full font-mono text-sm`}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
      />
      <datalist id={`${id}-lista`}>
        {sugestoes.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
    </>
  );
}
