import { Skeleton, SkeletonCards } from "@/components/ui/skeleton";

/**
 * Esqueleto da área de IA, com a MOLDURA que vai chegar: título, frase,
 * barra de abas e os blocos. Vale para as nove abas (é um `loading.tsx` de
 * segmento). Sem ele, o clique numa aba que consulta o faturamento parecia
 * não ter funcionado, e a pessoa clicava de novo.
 */
export default function Carregando() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-6 py-6" aria-busy="true">
      <span className="sr-only" role="status">
        Carregando…
      </span>
      <div className="space-y-2">
        <Skeleton variant="text" className="h-8 w-64" />
        <Skeleton variant="text" className="h-4 w-full max-w-xl" />
      </div>
      <Skeleton className="h-9 w-full max-w-3xl rounded-md" />
      <SkeletonCards count={3} />
    </div>
  );
}
