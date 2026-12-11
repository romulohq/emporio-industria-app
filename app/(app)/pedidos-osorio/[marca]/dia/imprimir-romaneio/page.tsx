import { notFound } from "next/navigation";
import { RomaneioView } from "../../../../pedidos/_views/romaneio-view";
import { osorioOrdersFor } from "@/lib/orders/units";
import { parseBrand } from "@/lib/stores/brand";

export default async function ImprimirRomaneioOsorioPage({
  params,
  searchParams,
}: {
  params: Promise<{ marca: string }>;
  searchParams: Promise<{ date?: string; loja?: string }>;
}) {
  const brand = parseBrand((await params).marca);
  if (!brand) notFound();
  return <RomaneioView ctx={osorioOrdersFor(brand)} searchParams={searchParams} />;
}
