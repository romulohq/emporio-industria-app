import { requireMenuAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { displayName } from "@/lib/compras/stock-materials";
import { fortalezaDateISO } from "@/lib/dates";
import { cycleIsDue, lastPurchaseDay } from "@/lib/compras/cycle";
import { loadOpenIncidents } from "@/lib/compras/incidents";
import { readPurchaseDay } from "@/lib/compras/purchase-day";
import { PurchaseIncidents, StartPurchaseCard, type IncidentView, type ResolvedIncidentView } from "@/components/compras/purchase-cycle-ui";
import { PurchaseReport, type DraftRow, type ReportRow, type SupplierOption } from "@/components/compras/purchase-report";

export default async function RelatorioDeComprasPage() {
  const { profile } = await requireMenuAccess("compras");
  const supabase = await createClient();
  const today = fortalezaDateISO();

  const [weekday, { data: cycle }] = await Promise.all([
    readPurchaseDay(),
    supabase.from("purchase_cycles").select("id, cycle_date, started_at, stock_refreshed_at, legacy").order("started_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const due = cycleIsDue((cycle?.cycle_date as string | undefined) ?? null, today, weekday);

  const [{ data: materials }, { data: counts }, { data: suppliers }, { data: links }, { data: drafts }, { data: snapshot }] = await Promise.all([
    supabase.from("stock_materials").select("id, name, group_name, unit, min_quantity, position").eq("active", true).order("position"),
    // o último estoque de cada item: a contagem mais recente
    supabase.from("stock_material_counts").select("material_id, quantity, count_date").order("count_date", { ascending: false }).limit(4000),
    supabase.from("suppliers").select("id, name, contact, phone, default_lead_days").eq("active", true).order("name"),
    supabase.from("stock_material_suppliers").select("material_id, supplier_id"),
    supabase.from("purchase_draft_items").select("*"),
    // o estoque congelado do ciclo em andamento
    cycle ? supabase.from("purchase_cycle_stock").select("material_id, quantity, count_date").eq("cycle_id", cycle.id as string) : Promise.resolve({ data: [] }),
  ]);

  // o último estoque de cada item: o congelado no início do ciclo (ou a contagem mais recente quando ainda não há ciclo)
  const last = new Map<string, { quantity: number; date: string }>();
  if (cycle) {
    for (const c of snapshot ?? []) last.set(c.material_id as string, { quantity: Number(c.quantity), date: c.count_date as string });
  } else {
    for (const c of counts ?? []) {
      const id = c.material_id as string;
      if (!last.has(id)) last.set(id, { quantity: Number(c.quantity), date: c.count_date as string });
    }
  }

  // chegou o dia da compra e o ciclo novo ainda não começou: o relatório fica fechado até apertar "Iniciar compras"
  if (due && weekday) {
    const latestCount = (counts ?? []).reduce<string | null>((max, c) => (max === null || (c.count_date as string) > max ? (c.count_date as string) : max), null);
    const pendingIncidents = await loadOpenIncidents(supabase, new Date().toISOString(), today);
    return (
      <StartPurchaseCard purchaseDay={weekday} dueDate={lastPurchaseDay(today, weekday)} lastCountDate={latestCount} incidentsCount={pendingIncidents.length} isAdmin={profile.is_admin} />
    );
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
  const stockLabel = cycle
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(cycle.stock_refreshed_at as string))
    : null;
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
  return (
    <PurchaseReport
      // a tela recomeça do que veio do servidor quando o estoque é atualizado ou uma devolutiva é registrada
      key={`${cycle?.id ?? "sem"}-${cycle?.stock_refreshed_at ?? ""}-${resolvedViews.length}`}
      rows={rows}
      suppliers={options}
      initialDrafts={draftMap}
      cycle={cycle ? { stockLabel: stockLabel ?? "", purchaseDay: weekday } : null}
      purchaseDay={weekday}
      isAdmin={profile.is_admin}
      openIncidents={incidentViews.length}
      incidents={<PurchaseIncidents key="incidentes" open={incidentViews} resolved={resolvedViews} today={today} />}
    />
  );
}
