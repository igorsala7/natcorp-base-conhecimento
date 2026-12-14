import type { Metadata } from "next";
import type { ReactNode } from "react";
import { TemaClaro } from "@/components/gestao/tema-claro";

/**
 * Área de gestão do cliente — servida em iFrame dentro do APEX.
 *
 * `dynamic = "force-dynamic"`: a identidade vem do token na querystring e o
 * conteúdo é de UM cliente. Qualquer cache de rota aqui corre o risco de servir
 * a página renderizada para a base A a alguém da base B — o modo exato de
 * falha que este produto não pode ter.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Gestão do assistente",
  robots: { index: false, follow: false },
};

export default function GestaoLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* Tema claro fixo: a tela vive dentro do APEX, que é claro. Ver o
          comentário do componente — são duas peças, e esta é a do primeiro
          paint; a outra é o `forcedTheme` em Providers. */}
      <TemaClaro />
      {/* Tokens congelados de antes da identidade v2 (16/10/2026): esta tela
          vive no APEX do cliente e "não muda" (PRODUCT.md). `contents` não
          cria caixa, só carrega as variáveis para os filhos. */}
      <div className="tokens-legado contents">{children}</div>
    </>
  );
}
