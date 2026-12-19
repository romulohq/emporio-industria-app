import { createAdminClient } from "@/lib/supabase/admin";
import { isWeekday } from "@/lib/compras/cycle";
import type { Weekday } from "@/lib/types/database.types";

export const PURCHASE_DAY_KEY = "purchase_day";

/** O dia da semana em que a compra é feita (null: sem dia fixo, o ciclo de compras fica desligado). */
export async function readPurchaseDay(): Promise<Weekday | null> {
  const { data } = await createAdminClient().from("app_settings").select("value").eq("key", PURCHASE_DAY_KEY).maybeSingle();
  const value = (data?.value as string | undefined) ?? null;
  return isWeekday(value) ? value : null;
}
