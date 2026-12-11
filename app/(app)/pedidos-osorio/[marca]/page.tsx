import { notFound } from "next/navigation";
import { MonitorView } from "../../pedidos/_views/monitor-view";
import { osorioOrdersFor } from "@/lib/orders/units";
import { parseBrand } from "@/lib/stores/brand";

export default async function PedidosOsorioPage({ params }: { params: Promise<{ marca: string }> }) {
  const brand = parseBrand((await params).marca);
  if (!brand) notFound();
  return <MonitorView ctx={osorioOrdersFor(brand)} />;
}
