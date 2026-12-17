import { requireMenuAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { fortalezaDateISO } from "@/lib/dates";
import { ReceivingBoard, type SupplierInfo } from "@/components/compras/receiving-board";
import { ReceivingLive } from "@/components/compras/receiving-live";
import type { ReceivingItem } from "@/lib/compras/purchases";
import type { PurchaseItem } from "@/lib/types/database.types";

export default async function RecebimentoPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  await requireMenuAccess("compras");
  const { data: dateParam } = await searchParams;
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : null;
  const today = fortalezaDateISO();
  const supabase = await createClient();

  // sem data: tudo o que ainda está aguardando (de qualquer compra) mais o que foi comprado hoje; com data: as compras daquele dia
  const [{ data: batches }, { data: pending }] = await Promise.all([
    supabase.from("purchase_batches").select("id, purchase_date").eq("purchase_date", date ?? today),
    date ? Promise.resolve({ data: [] as PurchaseItem[] }) : supabase.from("purchase_items").select("*").eq("status", "aguardando"),
  ]);
  const batchIds = (batches ?? []).map((b) => b.id as string);
  const { data: ofDay } = batchIds.length > 0 ? await supabase.from("purchase_items").select("*").in("batch_id", batchIds) : { data: [] as PurchaseItem[] };

  const merged = new Map<string, PurchaseItem>();
  for (const it of [...(pending ?? []), ...(ofDay ?? [])] as PurchaseItem[]) merged.set(it.id, it);
  const all = [...merged.values()];

  const allBatchIds = [...new Set(all.map((i) => i.batch_id))];
  const [{ data: batchDates }, { data: suppliers }] = await Promise.all([
    allBatchIds.length > 0 ? supabase.from("purchase_batches").select("id, purchase_date").in("id", allBatchIds) : Promise.resolve({ data: [] }),
    supabase.from("suppliers").select("id, name, contact, phone"),
  ]);
  const dateOfBatch = new Map((batchDates ?? []).map((b) => [b.id as string, b.purchase_date as string]));

  const items: ReceivingItem[] = all.map((i) => ({
    id: i.id,
    name: i.name,
    supplierId: i.supplier_id,
    supplierName: i.supplier_name,
    quantity: i.quantity === null ? null : Number(i.quantity),
    unit: i.unit,
    position: Number(i.position),
    expectedDate: i.expected_date,
    purchaseDate: dateOfBatch.get(i.batch_id) ?? today,
    status: i.status,
    receivedQuantity: i.received_quantity === null ? null : Number(i.received_quantity),
    receivedAt: i.received_at,
    note: i.note,
  }));
  const supplierInfo: SupplierInfo[] = (suppliers ?? []).map((s) => ({
    id: s.id as string,
    contact: (s.contact as string | null) ?? "",
    phone: (s.phone as string | null) ?? "",
  }));

  return (
    <>
      <ReceivingLive />
      <ReceivingBoard items={items} suppliers={supplierInfo} today={today} date={date} />
    </>
  );
}
