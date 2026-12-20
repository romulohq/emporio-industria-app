import { createAdminClient } from "@/lib/supabase/admin";
import { fortalezaDateISO, formatBrDate } from "@/lib/dates";
import { loadPurchaseLock } from "@/lib/compras/order";
import { PurchaseLockBanner } from "@/components/compras/purchase-lock-banner";
import { MaterialsPublicForm } from "@/components/public/materials-count-form";
import { displayName } from "@/lib/compras/stock-materials";
import { submitMaterialsCount } from "./actions";

export default async function ContarMateriasPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();

  const { data: setting } = await admin.from("app_settings").select("value").eq("key", "materials_count_token").maybeSingle();
  if (!setting || setting.value !== token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
        <div className="max-w-sm rounded-lg border border-neutral-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-neutral-900">Link inválido</h1>
          <p className="mt-2 text-sm text-neutral-500">
            Este link de contagem de matérias-primas não é válido. Fale com o administrador para receber um novo link.
          </p>
        </div>
      </div>
    );
  }

  const today = fortalezaDateISO();
  const [lock, { data: materials }, { data: counts }] = await Promise.all([
    loadPurchaseLock(admin),
    admin.from("stock_materials").select("id, name, group_name, unit, position").eq("active", true).order("position"),
    admin.from("stock_material_counts").select("material_id, quantity").eq("count_date", today),
  ]);
  const countById = new Map((counts ?? []).map((c) => [c.material_id as string, Number(c.quantity)]));

  return (
    <div className="mx-auto min-h-screen max-w-md bg-neutral-50 px-4 pb-24 pt-6">
      <h1 className="text-xl font-bold text-neutral-900">Contagem de matérias-primas</h1>
      <p className="mb-4 mt-1 text-sm text-neutral-500">
        {formatBrDate(today)} — informe a quantidade que há em estoque de cada item. Deixe em branco o que não contou.
      </p>
      {lock && <PurchaseLockBanner byName={lock.byName} className="mb-4" />}
      <MaterialsPublicForm
        materials={(materials ?? []).map((m) => ({
          id: m.id as string,
          name: displayName(String(m.name)),
          groupName: m.group_name as string,
          unit: m.unit as string,
          position: Number(m.position),
          quantity: countById.get(m.id as string) ?? null,
        }))}
        action={submitMaterialsCount.bind(null, token)}
      />
    </div>
  );
}
