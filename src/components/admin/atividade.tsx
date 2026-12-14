"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, AlertTriangle, X } from "lucide-react";
import { atividadeRecente, dispensarAtividade, type ItemAtividade } from "@/app/(admin)/admin/(app)/atividade-actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { carimbo } from "@/lib/format/quando";
import { useFocoPreso } from "@/components/ui/use-foco-preso";

/**
 * O TRABALHO QUE SOBREVIVE À TELA QUE O DISPAROU.
 *
 * São dez filas de job e nenhuma era visível depois que a pessoa saía da página
 * de origem: quem saía de "Importar" perdia a importação de vista, e a única
 * forma de saber se terminou era voltar lá.
 *
 * Isso não era falta de feedback — há toast em 42 arquivos, barra de progresso
 * no topo e um overlay bloqueante. Aviso efêmero não cobre um trabalho que dura
 * mais que a visita à página; ele avisa e some, e o job continua.
 *
 * O indicador só aparece quando há ALGO. Um ícone permanentemente aceso vira
 * mobília e deixa de ser lido — e o dia em que uma importação falhar, ninguém
 * vai notar diferença.
 */

const ROTULO: Record<string, string> = {
  importacao: "Importação",
  embeddings: "Embeddings",
  ontologia: "Ontologia",
  traducao: "Tradução",
  lote: "Processamento em lote",
  captura: "Captura de tela",
  dicionario: "Dicionário de dados",
  analise: "Análise",
  analise_widget: "Análise do widget",
  backup: "Backup",
};

/**
 * O ESTADO, em português.
 *
 * O badge mostrava `i.status` cru — o valor do banco. Numa interface
 * inteiramente em português, apareciam "QUEUED" e "PREVIEW" em caixa-alta,
 * as únicas palavras em inglês na tela. Não é detalhe de tradução: `preview`
 * não diz a ninguém que a importação está PARADA esperando revisão, e é
 * justamente esse o estado em que ela precisa de uma ação humana.
 *
 * O mapa de `tipo` logo acima já fazia isso desde sempre. Faltou aplicar a
 * mesma ideia ao vizinho de baixo — o tipo de omissão que só se vê olhando a
 * tela, porque nada quebra.
 */
const ROTULO_STATUS: Record<string, string> = {
  queued: "na fila",
  running: "rodando",
  extracting: "extraindo",
  inferring: "analisando",
  importing: "importando",
  improving: "melhorando",
  processing: "processando",
  preview: "aguardando revisão",
  error: "erro",
};

const INTERVALO = 15_000;


export function Atividade() {
  const [itens, setItens] = useState<ItemAtividade[]>([]);
  const [aberta, setAberta] = useState(false);
  const painelRef = useRef<HTMLDivElement>(null);
  useFocoPreso(aberta, painelRef, () => setAberta(false));
  const [limpando, setLimpando] = useState(false);

  const carregar = useCallback(() => {
    void atividadeRecente().then(setItens);
  }, []);

  useEffect(() => {
    carregar();
    // Sondagem simples em vez de Realtime: são dez tabelas, e assinar as dez
    // custaria mais canal do que o problema pede. Quinze segundos é folgado
    // para um trabalho que dura minutos.
    const t = setInterval(carregar, INTERVALO);
    return () => clearInterval(t);
  }, [carregar]);

  const comErro = itens.filter((i) => i.status === "error");
  const emCurso = itens.filter((i) => i.status !== "error");

  /**
   * Some da lista NA HORA e só depois confirma com o servidor.
   *
   * A sondagem é de 15s: esperar a volta deixaria o item na tela por até um
   * ciclo inteiro depois do clique, e a pessoa clicaria de novo. Se o servidor
   * recusar, `carregar()` traz o item de volta — que é a informação honesta.
   */
  async function limpar(alvos: ItemAtividade[]) {
    if (!alvos.length) return;
    const chaves = new Set(alvos.map((i) => `${i.tipo}|${i.id}`));
    setItens((atuais) => atuais.filter((i) => !chaves.has(`${i.tipo}|${i.id}`)));
    setLimpando(true);
    try {
      await dispensarAtividade(alvos.map((i) => ({ tipo: i.tipo, id: i.id })));
    } finally {
      setLimpando(false);
      carregar();
    }
  }
  if (itens.length === 0 && !aberta) return null;

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setAberta(true);
          carregar();
        }}
        aria-label={`Atividade: ${emCurso.length} em andamento, ${comErro.length} com erro`}
        className="gap-1.5"
      >
        {comErro.length > 0 ? (
          <AlertTriangle className="text-danger" />
        ) : (
          // O giro é o próprio sinal de "acontecendo" — sem ele, o ícone parado
          // não distingue trabalho em curso de trabalho terminado.
          <Activity className="animate-pulse motion-reduce:animate-none" />
        )}
        <span className="tabular-nums">{itens.length}</span>
      </Button>

      {aberta && (
        <div className="superficie-clara fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/40" onClick={() => setAberta(false)} role="presentation" />
          {/* O diálogo é o PAINEL. No invólucro, o `aria-modal` cobria também o
              scrim — e o painel não tinha Escape nem foco preso: abrir a
              Atividade pelo teclado deixava a pessoa tabulando a tela atrás. */}
          <div
            ref={painelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Atividade"
            className="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col border-l border-border bg-surface shadow-3"
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-text">Atividade</h2>
              <div className="flex items-center gap-1">
                {/* Só aparece quando há o que limpar, e só alcança os ERROS:
                    dispensar um job em curso esconderia exatamente o que a
                    gaveta existe para mostrar, e ele voltaria a aparecer ao
                    falhar — pior que não ter o botão. */}
                {comErro.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => void limpar(comErro)} loading={limpando} loadingLabel="Limpando">
                    Limpar {comErro.length === 1 ? "erro" : `${comErro.length} erros`}
                  </Button>
                )}
                <Button variant="ghost" size="icon" onClick={() => setAberta(false)} aria-label="Fechar">
                  <X />
                </Button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-3">
              {itens.length === 0 ? (
                <EmptyState
                  icon={Activity}
                  title="Nada rodando"
                  description="Importações, embeddings e backups aparecem aqui enquanto acontecem — e ficam se falharem."
                />
              ) : (
                <ul className="space-y-2">
                  {[...comErro, ...emCurso].map((i) => (
                    <li
                      key={`${i.tipo}-${i.id}`}
                      className={cn(
                        "rounded-lg border p-3",
                        i.status === "error" ? "border-danger-line bg-danger-soft" : "border-border",
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-text">{ROTULO[i.tipo] ?? i.tipo}</span>
                        <Badge tone={i.status === "error" ? "danger" : "info"}>
                          {ROTULO_STATUS[i.status] ?? i.status}
                        </Badge>
                        {i.status !== "error" && (
                          <span className="ml-auto text-2xs tabular-nums text-text-muted">{i.progresso}%</span>
                        )}
                        {/* Dispensa individual — alcança também o job TRAVADO
                            em `queued`, que o "Limpar erros" não pega porque
                            ele nunca chega a falhar. */}
                        <Button
                          variant="ghost"
                          size="icon"
                          className={i.status === "error" ? "ml-auto size-6" : "size-6"}
                          onClick={() => void limpar([i])}
                          aria-label={`Dispensar ${ROTULO[i.tipo] ?? i.tipo}${i.rotulo ? ` — ${i.rotulo}` : ""}`}
                        >
                          <X className="size-3.5" />
                        </Button>
                      </div>

                      {/* Sempre presente, mesmo sem rótulo: é o carimbo que
                          diz se este item é de agora ou de horas atrás. */}
                      <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5 text-2xs text-text-muted">
                        <time dateTime={i.created_at} className="tabular-nums">
                          {carimbo(i.created_at).absoluto}
                        </time>
                        <span>·</span>
                        <span>{carimbo(i.created_at).relativo}</span>
                      </p>

                      {i.rotulo && <p className="mt-0.5 truncate text-xs text-text-muted">{i.rotulo}</p>}

                      {i.status === "error" && i.error && (
                        // A mensagem do worker inteira, não truncada: é o único
                        // lugar onde ela aparece depois que a tela de origem
                        // foi fechada.
                        <p className="mt-1.5 text-xs text-danger">{i.error}</p>
                      )}

                      {i.status !== "error" && (
                        <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-2">
                          <div
                            className="h-full rounded-full bg-primary transition-[width] duration-500"
                            style={{ width: `${Math.min(100, Math.max(0, i.progresso))}%` }}
                          />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
