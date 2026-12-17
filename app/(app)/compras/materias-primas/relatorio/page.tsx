import { requireMenuAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { displayName } from "@/lib/compras/stock-materials";
import { PurchaseReport, type DraftRow, type ReportRow, type SupplierOption } from "@/components/compras/purchase-report";

export default async function RelatorioDeComprasPage() {
  await requireMenuAccess("compras");
  const supabase = await createClient();

  const [{ data: materials }, { data: counts }, { data: suppliers }, { data: links }, { data: drafts }] = await Promise.all([
    supabase.from("stock_materials").select("id, name, group_name, unit, min_quantity, position").eq("active", true).order("position"),
    // o último estoque de cada item: a contagem mais recente
    supabase.from("stock_material_counts").select("material_id, quantity, count_date").order("count_date", { ascending: false }).limit(4000),
    supabase.from("suppliers").select("id, name, contact, phone").eq("active", true).order("name"),
    supabase.from("stock_material_suppliers").select("material_id, supplier_id"),
    supabase.from("purchase_draft_items").select("*"),
  ]);

  const last = new Map<string, { quantity: number; date: string }>();
  for (const c of counts ?? []) {
    const id = c.material_id as string;
    if (!last.has(id)) last.set(id, { quantity: Number(c.quantity), date: c.count_date as string });
  }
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
        expectedDate: (d.expected_date as string | null) ?? null,
        ordered: Boolean(d.ordered),
      } satisfies DraftRow,
    ])
  );

  if (rows.length === 0) return <p className="text-sm text-neutral-500">Nenhum item cadastrado na lista de matérias-primas ainda.</p>;
  return <PurchaseReport rows={rows} suppliers={options} initialDrafts={draftMap} />;
}
