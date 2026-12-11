import { notFound } from "next/navigation";
import { ResponsesView } from "../../../pedidos/_views/responses-view";
import { osorioOrdersFor } from "@/lib/orders/units";
import { parseBrand } from "@/lib/stores/brand";

export default async function RespostasLojasOsorioPage({
  params,
  searchParams,
}: {
  params: Promise<{ marca: string }>;
  searchParams: Promise<{ store?: string }>;
}) {
  const brand = parseBrand((await params).marca);
  if (!brand) notFound();
  return <ResponsesView ctx={osorioOrdersFor(brand)} searchParams={searchParams} />;
}
