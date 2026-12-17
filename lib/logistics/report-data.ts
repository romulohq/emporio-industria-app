import type { createAdminClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import type { MetricStop, MetricTrip } from "@/lib/logistics/metrics";
import type { LogisticsDriver, LogisticsStop, LogisticsTrip, LogisticsVehicle } from "@/lib/types/database.types";

type Admin = ReturnType<typeof createAdminClient>;

const chunk = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

/** Viagens (de `from` até `to`), paradas, motoristas, veículos e os nomes das lojas, prontos para os indicadores. */
export async function loadReportData(admin: Admin, from: string, to: string) {
  const [tripRows, { data: drivers }, { data: vehicles }] = await Promise.all([
    fetchAll<LogisticsTrip>((a, b) =>
      admin.from("logistics_trips").select("*").gte("trip_date", from).lte("trip_date", to).order("trip_date").order("id").range(a, b)
    ),
    admin.from("logistics_drivers").select("*"),
    admin.from("logistics_vehicles").select("*"),
  ]);

  const stopRows = (
    await Promise.all(
      chunk(
        tripRows.map((t) => t.id),
        80
      ).map((ids) => fetchAll<LogisticsStop>((a, b) => admin.from("logistics_stops").select("*").in("trip_id", ids).order("id").range(a, b)))
    )
  ).flat();

  const storeIds = [...new Set(stopRows.map((s) => s.store_id).filter((id): id is string => !!id))];
  const storeNames = new Map<string, string>();
  for (const ids of chunk(storeIds, 100)) {
    const { data } = await admin.from("stores").select("id, name").in("id", ids);
    for (const s of data ?? []) storeNames.set(s.id as string, s.name as string);
  }

  const trips: MetricTrip[] = tripRows.map((t) => ({
    id: t.id,
    date: t.trip_date,
    driverId: t.driver_id,
    vehicleId: t.vehicle_id,
    startedAt: t.started_at,
  }));
  const stops: MetricStop[] = stopRows.map((s) => ({
    tripId: s.trip_id,
    storeId: s.store_id,
    label: (s.store_id ? storeNames.get(s.store_id) : null) ?? s.label ?? "Parada avulsa",
    position: s.position,
    status: s.status,
    arrivedAt: s.arrived_at,
    doneAt: s.done_at,
  }));

  return { trips, stops, drivers: (drivers ?? []) as LogisticsDriver[], vehicles: (vehicles ?? []) as LogisticsVehicle[] };
}

/** A data da primeira viagem registrada (para o período "Tudo"). */
export async function firstTripDate(admin: Admin): Promise<string | null> {
  const { data } = await admin.from("logistics_trips").select("trip_date").order("trip_date", { ascending: true }).limit(1).maybeSingle();
  return (data?.trip_date as string | undefined) ?? null;
}
