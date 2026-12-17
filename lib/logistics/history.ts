import type { createAdminClient } from "@/lib/supabase/admin";
import { loadReportData } from "@/lib/logistics/report-data";
import { stayMinutes, tripMinutes, type MetricStop, type MetricTrip } from "@/lib/logistics/metrics";
import type { LogisticsStop, LogisticsTrip } from "@/lib/types/database.types";

type Admin = ReturnType<typeof createAdminClient>;

export type HistoryStop = {
  id: string;
  position: number;
  label: string;
  isStore: boolean;
  status: MetricStop["status"];
  arrivedAt: string | null;
  doneAt: string | null;
  stayMinutes: number | null;
  /** Minutos desde a conclusão da parada anterior (só quando foi medido de verdade). */
  travelFromPrevious: number | null;
  note: string | null;
  lat: number | null;
  lng: number | null;
};

export type HistoryTrip = {
  id: string;
  name: string;
  driverId: string | null;
  vehicleId: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  minutes: number | null;
  stops: HistoryStop[];
  done: number;
  skipped: number;
  pending: number;
};

export type HistoryDay = {
  date: string;
  trips: HistoryTrip[];
  deliveries: number;
  skipped: number;
  planned: number;
  driverIds: string[];
};

const minutesBetween = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 60000;

/** Agrupa viagens e paradas por dia, mais recente primeiro; só entram dias em que alguma parada foi marcada (ou a rota foi iniciada). */
export function buildHistory(input: {
  trips: MetricTrip[];
  stops: (MetricStop & { id: string; note: string | null; lat: number | null; lng: number | null })[];
  tripNames: Map<string, string>;
  today: string;
}): HistoryDay[] {
  const stopsByTrip = new Map<string, typeof input.stops>();
  for (const s of input.stops) stopsByTrip.set(s.tripId, [...(stopsByTrip.get(s.tripId) ?? []), s]);

  const days = new Map<string, HistoryTrip[]>();
  for (const trip of input.trips) {
    if (trip.date > input.today) continue;
    const own = (stopsByTrip.get(trip.id) ?? []).sort((a, b) => a.position - b.position);
    if (own.length === 0) continue;
    const touched = trip.startedAt !== null || own.some((s) => s.status !== "pending");
    if (!touched) continue;

    // deslocamento: da conclusão de uma parada à chegada na seguinte, na ordem em que o motorista chegou
    const arrivalOrder = own.filter((s) => s.arrivedAt).sort((a, b) => (a.arrivedAt as string).localeCompare(b.arrivedAt as string));
    const travelByStop = new Map<string, number>();
    for (let i = 1; i < arrivalOrder.length; i++) {
      const previousDone = arrivalOrder[i - 1].doneAt;
      if (!previousDone) continue;
      const gap = minutesBetween(previousDone, arrivalOrder[i].arrivedAt as string);
      if (gap >= 1 && gap <= 180) travelByStop.set(arrivalOrder[i].id, gap);
    }

    const dones = own.filter((s) => s.doneAt).map((s) => s.doneAt as string).sort();
    const stops: HistoryStop[] = own.map((s) => ({
      id: s.id,
      position: s.position,
      label: s.label,
      isStore: s.storeId !== null,
      status: s.status,
      arrivedAt: s.arrivedAt,
      doneAt: s.doneAt,
      stayMinutes: stayMinutes(s),
      travelFromPrevious: travelByStop.get(s.id) ?? null,
      note: s.note,
      lat: s.lat,
      lng: s.lng,
    }));

    const entry: HistoryTrip = {
      id: trip.id,
      name: input.tripNames.get(trip.id) ?? "Rota",
      driverId: trip.driverId,
      vehicleId: trip.vehicleId,
      startedAt: trip.startedAt,
      finishedAt: dones.at(-1) ?? null,
      minutes: tripMinutes(trip, own),
      stops,
      done: own.filter((s) => s.status === "done").length,
      skipped: own.filter((s) => s.status === "skipped").length,
      pending: own.filter((s) => s.status === "pending" || s.status === "arrived").length,
    };
    days.set(trip.date, [...(days.get(trip.date) ?? []), entry]);
  }

  return [...days.entries()]
    .map(([date, trips]) => ({
      date,
      trips: trips.sort((a, b) => (a.startedAt ?? a.stops[0]?.arrivedAt ?? "9").localeCompare(b.startedAt ?? b.stops[0]?.arrivedAt ?? "9")),
      deliveries: trips.reduce((sum, t) => sum + t.done, 0),
      skipped: trips.reduce((sum, t) => sum + t.skipped, 0),
      planned: trips.reduce((sum, t) => sum + t.stops.length, 0),
      driverIds: [...new Set(trips.map((t) => t.driverId).filter((id): id is string => !!id))],
    }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** Lê tudo do período e devolve os dias prontos para a tela, com motoristas e veículos para os nomes. */
export async function loadHistory(admin: Admin, from: string, to: string) {
  const data = await loadReportData(admin, from, to);

  // nome da rota (rotas fixas pelo cadastro; rotas extras pelo nome da viagem) e dados extras das paradas
  const { data: tripRows } = await admin.from("logistics_trips").select("id, name, route_id").gte("trip_date", from).lte("trip_date", to);
  const routeIds = [...new Set((tripRows ?? []).map((t) => t.route_id as string | null).filter((id): id is string => !!id))];
  const routeNames = new Map<string, string>();
  if (routeIds.length) {
    const { data: routes } = await admin.from("delivery_routes").select("id, name").in("id", routeIds);
    for (const r of routes ?? []) routeNames.set(r.id as string, r.name as string);
  }
  const tripNames = new Map<string, string>(
    ((tripRows ?? []) as Pick<LogisticsTrip, "id" | "name" | "route_id">[]).map((t) => [t.id, t.name ?? (t.route_id ? routeNames.get(t.route_id) : undefined) ?? "Rota extra"])
  );

  // as paradas do loader não trazem id, observação nem coordenadas: busca esses campos pelos mesmos viagens
  const extra = new Map<string, Pick<LogisticsStop, "id" | "note" | "arrived_lat" | "arrived_lng">>();
  for (let i = 0; i < data.trips.length; i += 80) {
    const ids = data.trips.slice(i, i + 80).map((t) => t.id);
    const { data: rows } = await admin.from("logistics_stops").select("id, trip_id, position, note, arrived_lat, arrived_lng").in("trip_id", ids);
    for (const r of rows ?? []) extra.set(`${r.trip_id}:${r.position}`, r as Pick<LogisticsStop, "id" | "note" | "arrived_lat" | "arrived_lng">);
  }
  const stops = data.stops.map((s) => {
    const e = extra.get(`${s.tripId}:${s.position}`);
    return { ...s, id: e?.id ?? `${s.tripId}:${s.position}`, note: e?.note ?? null, lat: e?.arrived_lat ?? null, lng: e?.arrived_lng ?? null };
  });

  const today = to;
  return {
    days: buildHistory({ trips: data.trips, stops, tripNames, today }),
    drivers: data.drivers,
    vehicles: data.vehicles,
  };
}
