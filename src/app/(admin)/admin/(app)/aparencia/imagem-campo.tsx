"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Campo de imagem da Aparência: enviar, ver a miniatura e remover. */
export function ImagemCampo({
  rotulo,
  valor,
  enviando,
  onEnviar,
  onLimpar,
  dica,
  rotuloClassName = "block text-sm font-medium text-text",
}: {
  rotulo: string;
  valor: string | null;
  enviando: boolean;
  onEnviar: () => void;
  onLimpar: () => void;
  dica?: string;
  /** Dentro do editor de cards os rótulos são menores; aqui o campo segue o vizinho. */
  rotuloClassName?: string;
}) {
  return (
    <div className="space-y-1.5">
      <span className={rotuloClassName}>{rotulo}</span>
      {valor ? (
        <div className="flex items-center gap-2 rounded-md border border-border p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={valor} alt="" className="h-10 w-16 rounded-sm object-cover" />
          <span className="min-w-0 flex-1 truncate text-xs text-text-muted">{valor.split("/").pop()}</span>
          <Button variant="ghost" size="icon" title="Remover imagem" onClick={onLimpar}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      ) : (
        <Button variant="secondary" size="sm" onClick={onEnviar} disabled={enviando}>
          <ImagePlus className="size-4" /> {enviando ? "Enviando…" : "Enviar imagem"}
        </Button>
      )}
      {dica && <p className="text-xs text-text-muted">{dica}</p>}
    </div>
  );
}
