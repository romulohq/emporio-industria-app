import type { createClient } from "@/lib/supabase/server";
import { addDaysISO } from "@/lib/dates";
import { daysLate } from "@/lib/compras/purchases";
import { incidentKind } from "@/lib/compras/cycle";
import type { PurchaseIncidentKind } from "@/lib/types/database.types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type OpenIncident = {
  itemId: string;
  materialId: string | null;
  name: string;
  supplierId: string | null;
  supplierName: string;
  kind: PurchaseIncidentKind;
  quantity: number | null;
  receivedQuantity: number | null;
  unit: string | null;
  expectedDate: string | null;
  purchaseDate: string;
  daysLate: number;
};

/** Compras finalizadas há mais tempo que isso não geram incidência (já é história antiga). */
const LOOKBACK_DAYS = 45;

/**
 * As incidências em aberto de um ciclo: itens das compras finalizadas ANTES do início do ciclo que não foram entregues,
 * faltaram ou chegaram a menos e ainda não receberam devolutiva.
 */
export async function loadOpenIncidents(supabase: Supabase, cycleStartedAt: string, today: string): Promise<OpenIncident[]> {
  const since = new Date(Date.parse(cycleStartedAt) - LOOKBACK_DAYS * 86_400_000).toISOString();
  const { data: batches } = await supabase.from("purchase_batches").select("id, purchase_date").lt("finalized_at", cycleStartedAt).gte("finalized_at", since);
  if (!batches || batches.length === 0) return [];
  const dateOfBatch = new Map(batches.map((b) => [b.id as string, b.purchase_date as string]));

  const { data: items } = await supabase.from("purchase_items").select("*").in("batch_id", [...dateOfBatch.keys()]);
  if (!items || items.length === 0) return [];
  const { data: resolved } = await supabase.from("purchase_incidents").select("item_id").in("item_id", items.map((i) => i.id));
  const done = new Set((resolved ?? []).map((r) => r.item_id as string));

  const out: OpenIncident[] = [];
  for (const i of items) {
    if (done.has(i.id)) continue;
    const purchaseDate = dateOfBatch.get(i.batch_id) ?? addDaysISO(today, -LOOKBACK_DAYS);
    const quantity = i.quantity === null ? null : Number(i.quantity);
    const receivedQuantity = i.received_quantity === null ? null : Number(i.received_quantity);
    const source = { status: i.status, expectedDate: i.expected_date, purchaseDate, quantity, receivedQuantity };
    const kind = incidentKind(source, today);
    if (!kind) continue;
    out.push({
      itemId: i.id,
      materialId: i.material_id,
      name: i.name,
      supplierId: i.supplier_id,
      supplierName: i.supplier_name,
      kind,
      quantity,
      receivedQuantity,
      unit: i.unit,
      expectedDate: i.expected_date,
      purchaseDate,
      daysLate: kind === "nao_entregue" ? daysLate(source, today) : 0,
    });
  }
  return out.sort((a, b) => a.supplierName.localeCompare(b.supplierName, "pt-BR") || a.name.localeCompare(b.name, "pt-BR"));
}
