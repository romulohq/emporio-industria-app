"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAreaAccess } from "@/lib/auth/get-session";
import { createRouteSchema } from "@/lib/validations/route";
import { scheduleSchema, applyRouteImpactSchema } from "@/lib/validations/delivery-schedule";
import { computeRouteScheduleImpact } from "@/lib/orders/route-schedule-impact";
import { regenerateSectorDayOrder } from "@/lib/orders/regenerate-day-order";
import { relinkStoreReports, acknowledgeLateReportsForRegeneration } from "@/lib/orders/relink-store-reports";
import { slugify } from "@/lib/format/slugify";
import { parseBrand } from "@/lib/stores/brand";
import { fortalezaDateISO } from "@/lib/dates";
import { z } from "zod";
import type { StoreDeliveryDay, Weekday } from "@/lib/types/database.types";

export type FormState = { error?: string } | undefined;

export async function createRoute(_prevState: FormState, formData: FormData): Promise<FormState> {
  await requireAreaAccess("rotas");

  const parsed = createRouteSchema.safeParse({
    name: formData.get("name"),
    unit_id: formData.get("unit_id"),
    brand: formData.get("brand") || null,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  }

  const supabase = await createClient();
  // no Osório toda rota é de uma marca (Café ou Pão); no Rui não há marca
  const { data: unit } = await supabase.from("production_units").select("slug").eq("id", parsed.data.unit_id).maybeSingle();
  const isOsorio = (unit as { slug: string } | null)?.slug === "osorio-de-paiva";
  if (isOsorio && !parsed.data.brand) return { error: "Escolha a marca da rota: Empório do Pão ou Empório Café." };
  const { error } = await supabase.from("delivery_routes").insert({
    name: parsed.data.name,
    slug: slugify(parsed.data.name),
    unit_id: parsed.data.unit_id,
    brand: isOsorio ? parsed.data.brand : null,
  });

  if (error) {
    return { error: "Não foi possível criar a rota (nome já existe?)." };
  }

  revalidatePath("/admin/rotas");
  return undefined;
}

export async function saveUnitSchedule(formData: FormData) {
  await requireAreaAccess("rotas");

  const unitId = String(formData.get("unit_id"));
  let rawEntries: unknown;
  try {
    rawEntries = JSON.parse(String(formData.get("schedule") ?? "[]"));
  } catch {
    return;
  }

  const parsed = scheduleSchema.safeParse(rawEntries);
  if (!parsed.success || !unitId) return;

  const supabase = await createClient();

  // Osório: cada marca (Café / Pão) tem a sua grade; salvar uma não pode apagar os dias da outra
  const brand = parseBrand(String(formData.get("brand") ?? ""));
  const routesQuery = supabase.from("delivery_routes").select("id").eq("unit_id", unitId);
  const { data: routes } = await (brand ? routesQuery.eq("brand", brand) : routesQuery);
  const routeIds = (routes ?? []).map((r) => r.id);
  if (routeIds.length === 0) return;

  const { data: stores } = await supabase.from("stores").select("id").in("route_id", routeIds);
  const storeIds = (stores ?? []).map((s) => s.id);
  if (storeIds.length === 0) return;

  // a unit's schedule only holds that unit's stores (Osório and Rui routes have nothing to do with each other):
  // a schedule that mentions a store of another unit is refused whole, before anything is written or removed
  const unitStoreIds = new Set(storeIds);
  if (parsed.data.some((entry) => !unitStoreIds.has(entry.store_id))) return;

  const { data: existingRows } = await supabase
    .from("store_delivery_days")
    .select("store_id, weekday")
    .in("store_id", storeIds);
  const existingByKey = new Map(
    ((existingRows ?? []) as Pick<StoreDeliveryDay, "store_id" | "weekday">[]).map((d) => [
      `${d.store_id}:${d.weekday}`,
      d,
    ])
  );

  // full replace, but upsert-first: if the insert fails, nothing already saved is lost
  if (parsed.data.length > 0) {
    const { error } = await supabase
      .from("store_delivery_days")
      .upsert(parsed.data, { onConflict: "store_id,weekday" });
    if (error) return;
  }

  const submittedKeys = new Set(parsed.data.map((e) => `${e.store_id}:${e.weekday}`));
  const toDelete = [...existingByKey.keys()].filter((key) => !submittedKeys.has(key));
  for (const key of toDelete) {
    const [deleteStoreId, deleteWeekday] = key.split(":");
    await supabase
      .from("store_delivery_days")
      .delete()
      .eq("store_id", deleteStoreId)
      .eq("weekday", deleteWeekday as Weekday);
  }

  revalidatePath("/admin/rotas");

  // a store just added to or removed from a weekday may affect an
  // already-generated order for that weekday's next delivery — surface a
  // review step instead of changing a printed order silently
  const addedKeys = [...submittedKeys].filter((key) => !existingByKey.has(key));
  const changedWeekdays = new Set<Weekday>();
  for (const key of [...addedKeys, ...toDelete]) changedWeekdays.add(key.split(":")[1] as Weekday);

  // schedules and store reports are linked: reports already sent by a store newly added to a
  // weekday are re-attached to that delivery, so their status is judged against its deadline
  await relinkStoreReports(
    addedKeys.map((key) => {
      const [storeId, weekday] = key.split(":");
      return { storeId, weekday: weekday as Weekday };
    })
  );

  const { data: unitSectors } = await supabase.from("sectors").select("id").eq("unit_id", unitId);
  const impactGroups = await computeRouteScheduleImpact(
    changedWeekdays,
    (unitSectors ?? []).map((s) => s.id as string)
  );
  if (impactGroups.length > 0) {
    const params = new URLSearchParams({ unit_id: unitId });
    if (brand) params.set("marca", brand);
    for (const group of impactGroups) {
      params.append("sector_ids", group.sectorId);
      params.append("delivery_dates", group.deliveryDate);
    }
    redirect(`/admin/rotas/revisar-impacto?${params.toString()}`);
  }
}

const optionalId = z.preprocess((v) => (v === "" || v == null ? null : v), z.string().uuid().nullable());

/**
 * Motorista e veículo fixos de um carro. As viagens de hoje em diante que ainda não saíram e estavam com o padrão
 * antigo passam para o novo; o que foi trocado à mão para um dia fica como está.
 */
export async function saveCarDefaults(formData: FormData) {
  await requireAreaAccess("rotas");
  const parsed = z
    .object({ car: z.coerce.number().int().min(1).max(2), driver_id: optionalId, vehicle_id: optionalId })
    .safeParse({ car: formData.get("car"), driver_id: formData.get("driver_id"), vehicle_id: formData.get("vehicle_id") });
  if (!parsed.success) return;
  const admin = createAdminClient();
  const { car } = parsed.data;

  const { data: before } = await admin.from("logistics_cars").select("*").eq("car", car).maybeSingle();
  const { error } = await admin.from("logistics_cars").upsert(parsed.data, { onConflict: "car" });
  if (error) return;

  for (const field of ["driver_id", "vehicle_id"] as const) {
    const previous = before?.[field] ?? null;
    const next = parsed.data[field];
    if (previous === next) continue;
    const query = admin
      .from("logistics_trips")
      .update(field === "driver_id" ? { driver_id: next } : { vehicle_id: next })
      .eq("car", car)
      .gte("trip_date", fortalezaDateISO())
      .is("started_at", null);
    await (previous ? query.eq(field, previous) : query.is(field, null));
  }

  revalidatePath("/logistica", "layout");
}

/** Applies (regenerates) the day orders flagged as impacted by a route/schedule change. */
export async function applyRouteScheduleImpact(formData: FormData) {
  const { userId } = await requireAreaAccess("rotas");

  const parsed = applyRouteImpactSchema.safeParse({
    unit_id: formData.get("unit_id"),
    sector_ids: formData.getAll("sector_ids"),
    delivery_dates: formData.getAll("delivery_dates"),
  });
  if (!parsed.success || parsed.data.sector_ids.length !== parsed.data.delivery_dates.length) return;

  const { unit_id, sector_ids, delivery_dates } = parsed.data;

  for (let i = 0; i < sector_ids.length; i++) {
    await regenerateSectorDayOrder(
      sector_ids[i],
      delivery_dates[i],
      new Set(),
      "Alteração na rota/dias de entrega",
      userId
    );
    await acknowledgeLateReportsForRegeneration(sector_ids[i], delivery_dates[i], userId);
  }

  for (const base of ["/pedidos", "/pedidos-osorio"]) {
    revalidatePath(base);
    revalidatePath(`${base}/dia`);
  }
  revalidatePath("/pedidos-osorio", "layout");

  const admin = createAdminClient();
  const { data: unit } = await admin.from("production_units").select("slug").eq("id", unit_id).maybeSingle();
  redirect(`/admin/rotas${unit?.slug ? `?unit=${unit.slug}` : ""}`);
}
