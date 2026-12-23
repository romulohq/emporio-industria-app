import { requireMenuAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { fortalezaDateISO } from "@/lib/dates";
import { loadCurrentOrder } from "@/lib/compras/order";
import { fetchAll } from "@/lib/supabase/fetch-all";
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

  // com data: as compras daquele dia. Sem data: o pedido atual (tudo o que foi comprado desde o último "Novo pedido",
  // inclusive o que já chegou — é dele a porcentagem) e, de pedidos anteriores, o que ainda aguarda ou chegou hoje
  const [currentBatchIds, { data: open }] = await Promise.all([
    date
      ? supabase.from("purchase_batches").select("id").eq("purchase_date", date).then((r) => (r.data ?? []).map((b) => b.id as string))
      : loadCurrentOrder(supabase).then((order) => order.batchIds),
    date
      ? Promise.resolve({ data: [] as { batch_id: string }[] })
      : supabase.from("purchase_items").select("batch_id").or(`status.eq.aguardando,received_at.gte.${today}T00:00:00-03:00`),
  ]);
  const current = new Set(currentBatchIds);
  const batchIds = [...new Set([...currentBatchIds, ...(open ?? []).map((i) => i.batch_id as string)])];
  // em páginas: várias compras juntas podem passar do limite de 1000 linhas por consulta
  const all =
    batchIds.length > 0
      ? await fetchAll<PurchaseItem>((from, to) => supabase.from("purchase_items").select("*").in("batch_id", batchIds).order("id").range(from, to))
      : [];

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
    currentOrder: current.has(i.batch_id),
    quantityChanged: !!i.quantity_changed_at,
    originalQuantity: i.original_quantity === null || i.original_quantity === undefined ? null : Number(i.original_quantity),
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
