import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { StoreReportItems, type ReportItemProduct, type ReportItemStore } from "@/components/admin/store-report-items";
import { orderUnitOf, OSORIO_ORDERS } from "@/lib/orders/units";
import { sectorShownToStore } from "@/lib/stores/brand";
import { sameLinkStores, type LinkStore } from "@/lib/stores/same-link";
import { compareSectorNames } from "@/lib/format/sectors";
import type { Product, Sector, Store, StoreProductMin } from "@/lib/types/database.types";

export default async function ItensDoRelatoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: store } = await supabase.from("stores").select("*").eq("id", id).single();
  if (!store) notFound();

  const { data: route } = await supabase.from("delivery_routes").select("unit_id").eq("id", (store as Store).route_id).maybeSingle();
  const unitId = (route as { unit_id: string } | null)?.unit_id ?? "";
  const { data: unit } = await supabase.from("production_units").select("id, name, slug").eq("id", unitId).maybeSingle();
  const isOsorio = unit?.slug === OSORIO_ORDERS.unitSlug;

  const { data: sectors } = await supabase.from("sectors").select("*").eq("unit_id", unitId).order("name");
  const sectorList = (sectors ?? []) as Sector[];
  const sectorIds = sectorList.map((s) => s.id);
  const [{ data: products }, { data: mins }] = await Promise.all([
    sectorIds.length ? supabase.from("products").select("*").in("sector_id", sectorIds).eq("active", true).order("name") : Promise.resolve({ data: [] as Product[] }),
    supabase.from("store_product_mins").select("*").eq("store_id", id),
  ]);
  const minOf = new Map(((mins ?? []) as StoreProductMin[]).map((m) => [m.product_id, Number(m.min_quantity)]));
  const sectorName = new Map(sectorList.map((s) => [s.id, s.name]));

  const items: ReportItemProduct[] = ((products ?? []) as Product[])
    .filter((p) => !isOsorio || sectorShownToStore((store as Store).name, sectorName.get(p.sector_id) ?? ""))
    .map((p) => ({
      id: p.id,
      name: p.name,
      unit: orderUnitOf(p),
      sectorName: sectorName.get(p.sector_id) ?? "Outros",
      inReport: minOf.has(p.id),
      min: minOf.get(p.id) ?? 0,
    }))
    .sort((a, b) => compareSectorNames(a.sectorName, b.sectorName) || a.name.localeCompare(b.name, "pt-BR"));

  const [{ data: allStores }, { data: allRoutes }] = await Promise.all([
    supabase.from("stores").select("id, name, route_id, active"),
    supabase.from("delivery_routes").select("id, unit_id"),
  ]);
  const unitOfRoute = new Map(((allRoutes ?? []) as { id: string; unit_id: string }[]).map((r) => [r.id, r.unit_id]));
  const linkStores: LinkStore[] = ((allStores ?? []) as { id: string; name: string; route_id: string; active: boolean }[]).map((x) => ({
    id: x.id,
    name: x.name,
    unitId: unitOfRoute.get(x.route_id) ?? null,
    active: x.active,
  }));
  const origin = linkStores.find((x) => x.id === id) ?? { id, name: (store as Store).name, unitId: null, active: true };
  const others: ReportItemStore[] = sameLinkStores(origin, linkStores).map((x) => ({ id: x.id, name: x.name }));

  return <StoreReportItems storeId={id} storeName={(store as Store).name} unitName={unit?.name ?? "da unidade"} items={items} others={others} />;
}
