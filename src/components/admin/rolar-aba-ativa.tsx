"use client";

import { useEffect, useRef } from "react";

/**
 * No celular a barra de abas vira uma faixa que desliza para o lado. Sem isto,
 * quem abre "Limites e proteção" cai numa faixa mostrando só as primeiras
 * abas e não vê onde está. Centraliza a aba atual uma vez, ao montar; no
 * desktop a barra quebra linha e não há o que rolar.
 */
export function RolarAbaAtiva() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const nav = ref.current?.parentElement;
    const ativa = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !ativa || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = ativa.offsetLeft - (nav.clientWidth - ativa.offsetWidth) / 2;
  }, []);
  return <span ref={ref} hidden />;
}
