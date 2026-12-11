import { notFound } from "next/navigation";
import { HistoryView } from "../../../../pedidos/_views/history-view";
import { osorioOrdersFor } from "@/lib/orders/units";
import { parseBrand } from "@/lib/stores/brand";

export default async function HistoricoPedidosOsorioPage({ params }: { params: Promise<{ marca: string }> }) {
  const brand = parseBrand((await params).marca);
  if (!brand) notFound();
  return <HistoryView ctx={osorioOrdersFor(brand)} />;
}
