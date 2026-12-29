"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { fortalezaDateISO } from "@/lib/dates";
import { parseQuantity } from "@/lib/compras/stock-materials";
import { recordCountNotice } from "@/lib/notices/record";
import { UNNAMED_COUNTER } from "@/lib/notices/count-notices";

export type MaterialsSubmitState = { error?: string; success?: boolean; saved?: number } | undefined;

/** Contagem pública (por link) das matérias-primas: grava as quantidades de hoje de cada item preenchido. */
export async function submitMaterialsCount(token: string, _prev: MaterialsSubmitState, formData: FormData): Promise<MaterialsSubmitState> {
  const admin = createAdminClient();

  const { data: setting } = await admin.from("app_settings").select("value").eq("key", "materials_count_token").maybeSingle();
  if (!setting || setting.value !== token) return { error: "Link inválido. Peça um novo link ao administrador." };

  const { data: materials } = await admin.from("stock_materials").select("id").eq("active", true);
  const allowed = new Set((materials ?? []).map((m) => m.id as string));

  const today = fortalezaDateISO();
  const rows: { count_date: string; material_id: string; quantity: number; updated_at: string }[] = [];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("qty_")) continue;
    const id = key.slice(4);
    const quantity = parseQuantity(String(value));
    if (!allowed.has(id) || quantity === null || quantity > 100_000_000) continue;
    rows.push({ count_date: today, material_id: id, quantity, updated_at: new Date().toISOString() });
  }
  if (rows.length === 0) return { error: "Informe ao menos uma quantidade." };

  const { error } = await admin.from("stock_material_counts").upsert(rows, { onConflict: "count_date,material_id" });
  if (error) return { error: "Não foi possível enviar a contagem. Tente novamente." };

  await recordCountNotice({ kind: "materias", date: today, authorId: null, authorName: String(formData.get("counted_name") ?? "").trim().slice(0, 40) || UNNAMED_COUNTER, items: rows.length });
  revalidatePath("/compras/materias-primas");
  return { success: true, saved: rows.length };
}
