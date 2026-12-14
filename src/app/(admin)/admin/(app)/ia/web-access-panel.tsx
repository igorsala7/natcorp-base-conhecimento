"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Globe, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Surface } from "@/components/ui/surface";
import { controlClass } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { salvarWebFetch } from "./web-actions";

export type WebAccessData = { authoring: boolean; reader: boolean; allowlist: string[] };

/**
 * IA › Acesso à web: leitura de sites (scraping) pelos assistentes. Autoria (editor/Estúdio)
 * sem allowlist; leitor (portal/widget/API) restrito aos domínios listados.
 */
export function WebAccessPanel({ authoring, reader, allowlist }: WebAccessData) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [aut, setAut] = useState(authoring);
  const [led, setLed] = useState(reader);
  const [lista, setLista] = useState(allowlist.join("\n"));

  function salvar() {
    start(async () => {
      const r = await salvarWebFetch({ authoring: aut, reader: led, allowlist: lista });
      if (r.ok) toast.success(r.msg ?? "Salvo."); else toast.error(r.error);
      router.refresh();
    });
  }

  return (
    <Surface elevation={1} padding="lg">
      <h2 className="flex items-center gap-2 text-base font-semibold text-text">
        <Globe className="size-4 text-text-muted" aria-hidden="true" /> Quem pode usar a leitura de sites
      </h2>
      <p className="mt-1 max-w-[68ch] text-sm leading-relaxed text-text-muted">
        A IA lê só o <strong className="font-medium text-text">texto</strong> do site e o trata como fonte de
        informação, nunca como uma ordem. Endereços da rede interna da empresa são sempre bloqueados.
      </p>

      <div className="mt-5 space-y-4">
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-primary)]" checked={aut} onChange={(e) => setAut(e.target.checked)} />
          <span>
            <span className="font-semibold text-text">A equipe que escreve a documentação</span>
            <span className="block text-text-muted">
              No chat do editor e no “Criar com IA”. Pode ler qualquer site, porque é uso interno.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-primary)]" checked={led} onChange={(e) => setLed(e.target.checked)} />
          <span>
            <span className="font-semibold text-text">Os clientes</span>
            <span className="block text-text-muted">
              No portal, no widget e na API pública. Só os sites da lista abaixo. Com a lista vazia, nenhum site é
              lido, o que impede alguém de usar o chat público para copiar sites de terceiros.
            </span>
          </span>
        </label>
      </div>

      <div className={cn("mt-5", !led && "opacity-60")}>
        <label htmlFor="web-dominios" className="text-sm font-medium text-text">
          Sites que os clientes podem pedir para a IA ler
        </label>
        <textarea
          id="web-dominios"
          aria-describedby="web-dominios-dica"
          className={cn(controlClass, "mt-1 font-mono text-xs")}
          rows={4}
          placeholder={"natcorp.com.br\ndocs.exemplo.com"}
          value={lista}
          onChange={(e) => setLista(e.target.value)}
        />
        <p id="web-dominios-dica" className="mt-1 text-xs text-text-muted">
          Um site por linha, sem “https://”. Os subdomínios entram junto: <code>natcorp.com.br</code> também libera{" "}
          <code>www.natcorp.com.br</code>.
        </p>
      </div>

      <div className="mt-5">
        <Button onClick={salvar} disabled={pending}>
          <Save className="size-4" aria-hidden="true" /> {pending ? "Salvando…" : "Salvar"}
        </Button>
      </div>
    </Surface>
  );
}
