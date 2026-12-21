import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ScheduleRule } from "@/lib/delivery-schedule";

/** Lojas e setores da Fábrica Osório de Paiva (loja -> rota -> unidade; setor -> unidade). */
export type OsorioScope = { storeIds: Set<string>; sectorIds: Set<string> };

export async function loadOsorioScope(admin: SupabaseClient): Promise<OsorioScope> {
  const { data: unit } = await admin.from("production_units").select("id").eq("slug", "osorio-de-paiva").maybeSingle();
  if (!unit) return { storeIds: new Set(), sectorIds: new Set() };
  const [{ data: routes }, { data: sectors }] = await Promise.all([
    admin.from("delivery_routes").select("id").eq("unit_id", unit.id),
    admin.from("sectors").select("id").eq("unit_id", unit.id),
  ]);
  const routeIds = (routes ?? []).map((r) => r.id as string);
  const { data: stores } = routeIds.length ? await admin.from("stores").select("id").in("route_id", routeIds) : { data: [] as { id: string }[] };
  return {
    storeIds: new Set((stores ?? []).map((s) => s.id as string)),
    sectorIds: new Set((sectors ?? []).map((s) => s.id as string)),
  };
}

/** A regra de calendário de uma loja: as do Osório seguem a regra do Osório, todas as outras a de sempre. */
export function ruleForStore(osorio: OsorioScope, storeId: string): ScheduleRule {
  return osorio.storeIds.has(storeId) ? "osorio" : "rui";
}
