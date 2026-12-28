import { requireMenuAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { fortalezaDateISO } from "@/lib/dates";
import { firstName, loadCurrentOrder } from "@/lib/compras/order";
import { purchaseTimelines } from "@/lib/compras/purchase-timeline";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { ReceivingBoard, type SupplierInfo } from "@/components/compras/receiving-board";
import { ReceivingLive } from "@/components/compras/receiving-live";
import { staysInReceiving, type ReceivingItem } from "@/lib/compras/purchases";
import { canEditPurchaseQuantity } from "@/lib/compras/quantity-editors";
import type { PurchaseItem } from "@/lib/types/database.types";

export default async function RecebimentoPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const { userId } = await requireMenuAccess("compras");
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

  // a devolutiva das incidências decide o que sai daqui (cancelado ou refeito)
  const resolutionOf = new Map<string, string>();
  for (let from = 0; from < all.length; from += 100) {
    const ids = all.slice(from, from + 100).map((i) => i.id);
    const { data } = await supabase.from("purchase_incidents").select("item_id, resolution").in("item_id", ids);
    for (const r of data ?? []) resolutionOf.set(r.item_id as string, r.resolution as string);
  }
  const shown = all.filter((i) =>
    staysInReceiving(
      { status: i.status, receivedAt: i.received_at },
      { today, fullList: !!date || current.has(i.batch_id), resolution: resolutionOf.get(i.id) }
    )
  );

  const allBatchIds = [...new Set(shown.map((i) => i.batch_id))];
  const [{ data: batchDates }, { data: suppliers }] = await Promise.all([
    allBatchIds.length > 0 ? supabase.from("purchase_batches").select("id, purchase_date, finalized_at").in("id", allBatchIds) : Promise.resolve({ data: [] }),
    supabase.from("suppliers").select("id, name, contact, phone"),
  ]);
  const dateOfBatch = new Map((batchDates ?? []).map((b) => [b.id as string, b.purchase_date as string]));
  // compras anteriores ao "Novo pedido" atual: o que não chegou delas pode ser cancelado ou refeito aqui
  const { data: lastCycle } = await supabase.from("purchase_cycles").select("started_at, legacy").order("started_at", { ascending: false }).limit(1).maybeSingle();
  const previousBatches = new Set(
    lastCycle && !lastCycle.legacy
      ? (batchDates ?? []).filter((b) => new Date(b.finalized_at as string) < new Date(lastCycle.started_at as string)).map((b) => b.id as string)
      : []
  );

  const items: ReceivingItem[] = shown.map((i) => ({
    id: i.id,
    previousCycle: previousBatches.has(i.batch_id),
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

  // quando a compra foi iniciada e quando cada parte foi enviada para cá (com data escolhida, as compras do dia)
  const [{ data: cycles }, { data: sentBatches }] = await Promise.all([
    supabase.from("purchase_cycles").select("started_at, started_by_name, legacy").order("started_at", { ascending: false }).limit(200),
    current.size > 0 ? supabase.from("purchase_batches").select("finalized_at, finalized_by").in("id", [...current]) : Promise.resolve({ data: [] }),
  ]);
  const senderIds = [...new Set((sentBatches ?? []).map((b) => b.finalized_by as string | null).filter((v): v is string => !!v))];
  // nomes com o cliente de serviço: quem não é admin só enxerga o próprio perfil e veria a tela diferente
  const { data: senders } = senderIds.length > 0 ? await createAdminClient().from("profiles").select("id, full_name, email").in("id", senderIds) : { data: [] };
  const senderName = new Map((senders ?? []).map((p) => [p.id as string, firstName(p.full_name as string | null, p.email as string | null)]));
  const allCycles = (cycles ?? []).map((c) => ({ startedAt: c.started_at as string, startedBy: (c.started_by_name as string | null) ?? null, legacy: !!c.legacy }));
  const timelines = purchaseTimelines(
    allCycles,
    (sentBatches ?? []).map((b) => ({ finalizedAt: b.finalized_at as string, by: senderName.get(b.finalized_by as string) ?? null }))
  );
  // pedido novo iniciado e ainda não enviado
  const latest = allCycles[0];
  if (!date && latest && !latest.legacy && timelines.length === 0) timelines.push({ startedAt: latest.startedAt, startedBy: latest.startedBy, sent: [] });

  return (
    <>
      <ReceivingLive />
      <ReceivingBoard items={items} suppliers={supplierInfo} today={today} date={date} canEditQuantity={await canEditPurchaseQuantity(userId)} timelines={timelines} />
    </>
  );
}
