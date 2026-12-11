import { notFound } from "next/navigation";
import { DayView } from "../../../pedidos/_views/day-view";
import { osorioOrdersFor } from "@/lib/orders/units";
import { parseBrand } from "@/lib/stores/brand";

export default async function PedidosOsorioDiaPage({ params }: { params: Promise<{ marca: string }> }) {
  const brand = parseBrand((await params).marca);
  if (!brand) notFound();
  return <DayView ctx={osorioOrdersFor(brand)} />;
}
