import { redirect } from "next/navigation";

/**
 * O endereço antigo de "Operação › Custos de IA".
 *
 * Os custos moram em IA › Gastos desde 16/10/2026. Link salvo e favorito
 * continuam funcionando: o período e o cliente da URL vão junto, para quem
 * mandou "olha o consumo de setembro" não chegar no mês corrente.
 */
export default async function FaturamentoAntigo({
  searchParams,
}: {
  searchParams: Promise<{ de?: string; ate?: string; cliente?: string }>;
}) {
  const sp = await searchParams;
  const p = new URLSearchParams();
  if (sp.de) p.set("de", sp.de);
  if (sp.ate) p.set("ate", sp.ate);
  if (sp.cliente) p.set("cliente", sp.cliente);
  const q = p.toString();
  redirect(q ? `/admin/ia/gastos?${q}` : "/admin/ia/gastos");
}
