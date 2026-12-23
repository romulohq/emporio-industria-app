import { randomBytes } from "crypto";
import { requireUser } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { fortalezaDateISO } from "@/lib/dates";
import { loadHortifrutiMaterials, loadLatestCounts } from "@/lib/hortifruti/load";
import { HortifrutCountForm, type CountRow } from "@/components/compras/hortifrut-count-form";
import { HortifrutLinkCard } from "@/components/compras/hortifrut-link-card";
import type { HortifrutiCount } from "@/lib/types/database.types";

export default async function ContagemHortifrutPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const { profile, sectors } = await requireUser();
  const { data: dateParam } = await searchParams;
  const today = fortalezaDateISO();
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today;
  const supabase = await createClient();

  const [materials, { data: dayCounts }, latest, { data: setting }, { data: mins }] = await Promise.all([
    loadHortifrutiMaterials(supabase),
    supabase.from("hortifruti_counts").select("*").eq("count_date", date),
    loadLatestCounts(supabase, today),
    // only administrators can read the link code (row-level security)
    profile.is_admin
      ? supabase.from("app_settings").select("value").eq("key", "hortifruti_count_token").maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("hortifruti_mins").select("raw_material_id, min_quantity"),
  ]);

  // the public link is fixed: it is created the first time an administrator opens this screen and kept
  let token = (setting?.value as string | undefined) ?? null;
  if (profile.is_admin && !token) {
    token = randomBytes(18).toString("base64url");
    await supabase.from("app_settings").upsert({ key: "hortifruti_count_token", value: token, updated_at: new Date().toISOString() });
  }

  const countByMaterial = new Map(((dayCounts ?? []) as HortifrutiCount[]).map((c) => [c.raw_material_id, Number(c.quantity)]));
  const minByMaterial = new Map((mins ?? []).map((m) => [m.raw_material_id as string, Number(m.min_quantity)]));
  const rows: CountRow[] = materials.map((m) => ({
    min: minByMaterial.get(m.id) ?? null,
    id: m.id,
    name: m.name,
    unit: m.unit,
    quantity: countByMaterial.get(m.id) ?? null,
    lastDate: latest.get(m.id)?.date ?? null,
    lastQuantity: latest.get(m.id)?.quantity ?? null,
  }));

  return (
    <div className="space-y-4">
      {profile.is_admin && (
        <div className="print:hidden">
          <HortifrutLinkCard token={token} />
        </div>
      )}
      <HortifrutCountForm key={date} date={date} rows={rows} canEdit={profile.is_admin || sectors.length > 0} />
    </div>
  );
}
