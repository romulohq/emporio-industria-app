import { requireMenuAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { RECEIVING_HOURS_KEY, parseReceivingHours } from "@/lib/compras/receiving-hours";
import { displayName } from "@/lib/compras/stock-materials";
import { fortalezaDateISO } from "@/lib/dates";
import { loadOpenIncidents } from "@/lib/compras/incidents";
import { loadCurrentOrder } from "@/lib/compras/order";
import { canEditPurchaseQuantity } from "@/lib/compras/quantity-editors";
import { PurchaseIncidents, type IncidentView, type ResolvedIncidentView } from "@/components/compras/purchase-cycle-ui";
import { PurchaseReport, type DraftRow, type ReportRow, type SupplierOption } from "@/components/compras/purchase-report";

export default async function RelatorioDeComprasPage() {
  const { userId } = await requireMenuAccess("compras");
  const supabase = await createClient();
  const today = fortalezaDateISO();

  const { data: cycle } = await supabase
    .from("purchase_cycles")
    .select("id, cycle_date, started_at, stock_refreshed_at, legacy, finished_at, started_by_name")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  // compra em andamento: o estoque está travado (congelado) e os outros usuários são avisados
  const locked = Boolean(cycle && !cycle.legacy && !cycle.finished_at);
  const [{ data: materials }, { data: counts }, { data: suppliers }, { data: links }, { data: drafts }, { data: snapshot }] = await Promise.all([
    supabase.from("stock_materials").select("id, name, group_name, unit, min_quantity, position").eq("active", true).order("position"),
    // o último estoque de cada item: a contagem mais recente
    supabase.from("stock_material_counts").select("material_id, quantity, count_date").order("count_date", { ascending: false }).limit(4000),
    supabase.from("suppliers").select("id, name, contact, phone, default_lead_days").eq("active", true).order("name"),
    supabase.from("stock_material_suppliers").select("material_id, supplier_id"),
    supabase.from("purchase_draft_items").select("*"),
    // o estoque congelado do ciclo em andamento
    cycle && locked ? supabase.from("purchase_cycle_stock").select("material_id, quantity, count_date").eq("cycle_id", cycle.id as string) : Promise.resolve({ data: [] }),
  ]);

  // o último estoque de cada item: o travado no início da compra em andamento (ou a contagem mais recente quando não há compra em andamento)
  const last = new Map<string, { quantity: number; date: string }>();
  if (locked) {
    for (const c of snapshot ?? []) last.set(c.material_id as string, { quantity: Number(c.quantity), date: c.count_date as string });
  } else {
    for (const c of counts ?? []) {
      const id = c.material_id as string;
      if (!last.has(id)) last.set(id, { quantity: Number(c.quantity), date: c.count_date as string });
    }
  }

  // incidências do ciclo anterior (o ciclo que já estava em andamento antes deste recurso não tem)
  const openIncidents = cycle && !cycle.legacy ? await loadOpenIncidents(supabase, cycle.started_at as string, today) : [];
  const { data: resolvedRows } = cycle && !cycle.legacy
    ? await supabase.from("purchase_incidents").select("id, name, supplier_name, kind, resolution, new_expected_date, note").eq("cycle_id", cycle.id as string).order("resolved_at", { ascending: false })
    : { data: [] };
  const incidentViews: IncidentView[] = openIncidents.map((i) => ({
    itemId: i.itemId,
    name: i.name,
    supplierName: i.supplierName,
    kind: i.kind,
    quantity: i.quantity,
    receivedQuantity: i.receivedQuantity,
    unit: i.unit,
    expectedDate: i.expectedDate,
    purchaseDate: i.purchaseDate,
    daysLate: i.daysLate,
  }));
  const resolvedViews: ResolvedIncidentView[] = (resolvedRows ?? []).map((r) => ({
    id: r.id as string,
    name: r.name as string,
    supplierName: r.supplier_name as string,
    kind: r.kind as ResolvedIncidentView["kind"],
    resolution: r.resolution as ResolvedIncidentView["resolution"],
    newExpectedDate: (r.new_expected_date as string | null) ?? null,
    note: (r.note as string | null) ?? null,
  }));
  const stockLabel = cycle && locked
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(cycle.stock_refreshed_at as string))
    : null;
  const sinceLabel = cycle
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(cycle.started_at as string))
    : "";
  const order = await loadCurrentOrder(supabase);
  const supplierIdsOf = new Map<string, string[]>();
  for (const l of links ?? []) {
    const id = l.material_id as string;
    supplierIdsOf.set(id, [...(supplierIdsOf.get(id) ?? []), l.supplier_id as string]);
  }

  const rows: ReportRow[] = (materials ?? []).map((m) => ({
    id: m.id as string,
    name: displayName(m.name as string),
    groupName: m.group_name as string,
    unit: m.unit as string,
    min: Number(m.min_quantity),
    position: Number(m.position),
    stock: last.get(m.id as string)?.quantity ?? null,
    stockDate: last.get(m.id as string)?.date ?? null,
    supplierIds: supplierIdsOf.get(m.id as string) ?? [],
  }));
  const options: SupplierOption[] = (suppliers ?? []).map((s) => ({
    id: s.id as string,
    name: s.name as string,
    contact: (s.contact as string | null) ?? "",
    phone: (s.phone as string | null) ?? "",
    defaultLeadDays: (s.default_lead_days as number | null) ?? null,
  }));
  const draftMap: Record<string, DraftRow> = Object.fromEntries(
    (drafts ?? []).map((d) => [
      d.material_id as string,
      {
        hidden: Boolean(d.hidden),
        flagged: Boolean(d.flagged),
        supplierId: (d.supplier_id as string | null) ?? null,
        quantity: d.quantity === null ? null : Number(d.quantity),
        unit: (d.unit as string | null) ?? null,
        leadDays: Number(d.lead_days ?? 3),
        ordered: Boolean(d.ordered),
      } satisfies DraftRow,
    ])
  );

  if (rows.length === 0) return <p className="text-sm text-neutral-500">Nenhum item cadastrado na lista de matérias-primas ainda.</p>;
  const canEditQuantity = await canEditPurchaseQuantity(userId);
  // vale para quem tem o menu Compras, administrador ou não
  const { data: hoursSetting } = await createAdminClient().from("app_settings").select("value").eq("key", RECEIVING_HOURS_KEY).maybeSingle();
  return (
    <PurchaseReport
      canEditQuantity={canEditQuantity}
      receivingHours={parseReceivingHours(hoursSetting?.value as string | undefined)}
      // a tela recomeça do que veio do servidor quando o estoque é atualizado ou uma devolutiva é registrada
      key={`${cycle?.id ?? "sem"}-${locked ? "t" : "l"}-${cycle?.stock_refreshed_at ?? ""}-${resolvedViews.length}-${order.items.length}`}
      rows={rows}
      suppliers={options}
      initialDrafts={draftMap}
      today={today}
      lock={locked && cycle ? { byName: (cycle.started_by_name as string | null) ?? "Alguém", sinceLabel, stockLabel: stockLabel ?? "" } : null}
      order={order.items.map((i) => ({ id: i.id, materialId: i.materialId, name: i.name, supplierId: i.supplierId, supplierName: i.supplierName, quantity: i.quantity, unit: i.unit, status: i.status }))}
      incidents={<PurchaseIncidents key="incidentes" open={incidentViews} resolved={resolvedViews} today={today} />}
    />
  );
}
