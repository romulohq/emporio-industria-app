import { randomBytes } from "crypto";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fortalezaDateISO } from "@/lib/dates";
import { loadPurchaseLock } from "@/lib/compras/order";
import { PurchaseLockBanner } from "@/components/compras/purchase-lock-banner";
import { MaterialsLinkCard } from "@/components/compras/materials-link-card";
import { MaterialsCountForm } from "@/components/compras/materials-count-form";
import type { MaterialRow } from "@/lib/compras/stock-materials";

export default async function MateriasPrimasPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const { profile, sectors } = await requireComprasAccess("compras-materias");
  // cadastrar matéria-prima nova: administradores e quem edita fichas técnicas (mesma regra da aba Produtos › Matérias-primas)
  const canAddMaterial = profile.is_admin || sectors.length > 0;
  const { data: dateParam } = await searchParams;
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : fortalezaDateISO();
  const supabase = await createClient();
  const admin = createAdminClient();

  const [lock, { data: materials }, { data: dayCounts }, { data: earlier }, { data: rawMaterials }, { data: setting }] = await Promise.all([
    loadPurchaseLock(admin),
    supabase.from("stock_materials").select("*").eq("active", true).order("position"),
    supabase.from("stock_material_counts").select("material_id, quantity").eq("count_date", date),
    // última contagem anterior ao dia aberto, para mostrar ao lado
    supabase
      .from("stock_material_counts")
      .select("material_id, quantity, count_date")
      .lt("count_date", date)
      .order("count_date", { ascending: false })
      .limit(3000),
    supabase.from("raw_materials").select("id, name"),
    // a tabela do código é só de administradores (segurança por linha): quem tem Matérias-primas lê pelo servidor
    admin.from("app_settings").select("value").eq("key", "materials_count_token").maybeSingle(),
  ]);

  // o link público é fixo: criado na primeira vez que a tela é aberta e mantido
  let token = (setting?.value as string | undefined) ?? null;
  if (!token) {
    // "ignoreDuplicates": se outra abertura da tela criou o código no mesmo instante, vale o primeiro; depois relê
    await admin
      .from("app_settings")
      .upsert(
        { key: "materials_count_token", value: randomBytes(18).toString("base64url"), updated_at: new Date().toISOString() },
        { onConflict: "key", ignoreDuplicates: true }
      );
    const { data: created } = await admin.from("app_settings").select("value").eq("key", "materials_count_token").maybeSingle();
    token = (created?.value as string | undefined) ?? null;
  }

  const countOf = new Map((dayCounts ?? []).map((c) => [c.material_id as string, Number(c.quantity)]));
  const lastOf = new Map<string, { date: string; quantity: number }>();
  for (const c of earlier ?? []) {
    const id = c.material_id as string;
    if (!lastOf.has(id)) lastOf.set(id, { date: c.count_date as string, quantity: Number(c.quantity) });
  }
  const rawName = new Map((rawMaterials ?? []).map((m) => [m.id as string, m.name as string]));

  const rows: MaterialRow[] = (materials ?? []).map((m) => ({
    id: m.id as string,
    name: m.name as string,
    groupName: m.group_name as string,
    unit: m.unit as string,
    min: Number(m.min_quantity),
    position: Number(m.position),
    rawMaterialName: m.raw_material_id ? (rawName.get(m.raw_material_id as string) ?? null) : null,
    quantity: countOf.get(m.id as string) ?? null,
    lastDate: lastOf.get(m.id as string)?.date ?? null,
    lastQuantity: lastOf.get(m.id as string)?.quantity ?? null,
  }));

  if (rows.length === 0) return <p className="text-sm text-neutral-500">Nenhum item cadastrado na lista de matérias-primas ainda.</p>;
  return (
    <div className="space-y-4">
      {lock && <PurchaseLockBanner byName={lock.byName} />}
      <MaterialsLinkCard token={token} />
      <MaterialsCountForm key={date} date={date} rows={rows} canAddMaterial={canAddMaterial} />
    </div>
  );
}
