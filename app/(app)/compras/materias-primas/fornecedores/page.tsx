import { requireUser } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { SuppliersManager, type SupplierRow, type MaterialOption } from "@/components/compras/suppliers-manager";
import { displayName } from "@/lib/compras/stock-materials";

export default async function FornecedoresPage() {
  await requireUser();
  const supabase = await createClient();

  const [{ data: suppliers }, { data: materials }, { data: links }] = await Promise.all([
    supabase.from("suppliers").select("*").order("name"),
    supabase.from("stock_materials").select("id, name, group_name, position").eq("active", true).order("position"),
    supabase.from("stock_material_suppliers").select("material_id, supplier_id"),
  ]);

  const byMaterial = new Map<string, string[]>();
  for (const l of links ?? []) {
    const sid = l.supplier_id as string;
    byMaterial.set(sid, [...(byMaterial.get(sid) ?? []), l.material_id as string]);
  }

  const rows: SupplierRow[] = (suppliers ?? []).map((s) => ({
    id: s.id as string,
    name: s.name as string,
    contact: (s.contact as string | null) ?? "",
    phone: (s.phone as string | null) ?? "",
    notes: (s.notes as string | null) ?? "",
    active: Boolean(s.active),
    defaultLeadDays: (s.default_lead_days as number | null) ?? null,
    materialIds: byMaterial.get(s.id as string) ?? [],
  }));
  const options: MaterialOption[] = (materials ?? []).map((m) => ({
    id: m.id as string,
    name: displayName(m.name as string),
    groupName: m.group_name as string,
    position: Number(m.position),
  }));

  return <SuppliersManager suppliers={rows} materials={options} />;
}
