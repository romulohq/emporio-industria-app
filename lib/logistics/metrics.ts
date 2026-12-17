import { dateToFortalezaISO, weekdayOfISODate, addDaysISO } from "@/lib/dates";
import type { Weekday } from "@/lib/types/database.types";

/**
 * Indicadores da Logística, calculados só com o que o motorista marca no celular: a viagem do dia (data, motorista,
 * veículo, saída) e cada parada (chegada, conclusão, situação). Tudo aqui é puro (sem banco), para poder testar.
 *
 * Tempos que não dá para confiar ficam de fora das médias: quando o motorista marca "cheguei" e "concluí" quase juntos
 * (menos de 1 minuto), o tempo na loja não foi medido; o mesmo vale para o deslocamento entre duas paradas.
 */

export type MetricTrip = {
  id: string;
  date: string; // AAAA-MM-DD
  driverId: string | null;
  vehicleId: string | null;
  startedAt: string | null;
};

export type MetricStop = {
  tripId: string;
  storeId: string | null;
  label: string; // nome da loja ou da parada avulsa
  position: number;
  status: "pending" | "arrived" | "done" | "skipped";
  arrivedAt: string | null;
  doneAt: string | null;
};

/** Faixas aceitas como medidas de verdade (em minutos). */
export const MIN_MEASURED_MINUTES = 1;
export const MAX_STAY_MINUTES = 240;
export const MAX_TRAVEL_MINUTES = 180;
export const MIN_TRIP_MINUTES = 10;
export const MAX_TRIP_MINUTES = 16 * 60;

const avg = (values: number[]): number | null => (values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length);
const minutesBetween = (fromIso: string, toIso: string) => (new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000;

/** Hora cheia (0–23) de um instante, no horário de Fortaleza. */
export function fortalezaHour(iso: string): number {
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Fortaleza", hour: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  return Number(hour);
}

export type Measure = { average: number | null; count: number };

const measure = (values: number[]): Measure => ({ average: avg(values), count: values.length });

/** Tempo na loja (chegada → conclusão), em minutos, só quando foi de fato medido. */
export function stayMinutes(stop: Pick<MetricStop, "status" | "arrivedAt" | "doneAt">): number | null {
  if (stop.status !== "done" || !stop.arrivedAt || !stop.doneAt) return null;
  const minutes = minutesBetween(stop.arrivedAt, stop.doneAt);
  return minutes >= MIN_MEASURED_MINUTES && minutes <= MAX_STAY_MINUTES ? minutes : null;
}

/** Deslocamentos entre uma loja e a seguinte (conclusão → chegada na próxima), na ordem em que o motorista chegou. */
export function travelMinutes(stops: MetricStop[]): number[] {
  const visited = stops
    .filter((s) => s.arrivedAt)
    .sort((a, b) => new Date(a.arrivedAt as string).getTime() - new Date(b.arrivedAt as string).getTime());
  const gaps: number[] = [];
  for (let i = 1; i < visited.length; i++) {
    const previousDone = visited[i - 1].doneAt;
    if (!previousDone) continue;
    const gap = minutesBetween(previousDone, visited[i].arrivedAt as string);
    if (gap >= MIN_MEASURED_MINUTES && gap <= MAX_TRAVEL_MINUTES) gaps.push(gap);
  }
  return gaps;
}

/** Duração da viagem (saída → última conclusão), em minutos; null se não dá para medir direito. */
export function tripMinutes(trip: Pick<MetricTrip, "startedAt">, stops: MetricStop[]): number | null {
  const done = stops.filter((s) => s.status === "done" && s.doneAt);
  if (done.length === 0) return null;
  const arrivals = stops.filter((s) => s.arrivedAt).map((s) => s.arrivedAt as string).sort();
  const start = trip.startedAt ?? arrivals[0];
  if (!start) return null;
  const last = done.map((s) => s.doneAt as string).sort().at(-1) as string;
  const minutes = minutesBetween(start, last);
  return minutes >= MIN_TRIP_MINUTES && minutes <= MAX_TRIP_MINUTES ? minutes : null;
}

export type DayPoint = { date: string; deliveries: number; trips: number };
export type MonthPoint = { month: string; deliveries: number; trips: number }; // AAAA-MM
export type WeekdayPoint = { weekday: Weekday; deliveries: number; days: number; average: number };
export type HourPoint = { hour: number; arrivals: number };

export type DriverMetrics = {
  driverId: string | null;
  trips: number;
  daysWorked: number;
  deliveries: number;
  skipped: number;
  stay: Measure;
  travel: Measure;
  tripDuration: Measure;
  deliveriesPerHour: number | null;
  distinctStores: number;
};

export type StoreMetrics = {
  storeId: string;
  name: string;
  visits: number;
  stay: Measure;
  /** Horário médio de chegada (minutos desde 00:00, no horário de Fortaleza). */
  averageArrivalMinutes: number | null;
};

export type VehicleMetrics = { vehicleId: string | null; trips: number; deliveries: number };

export type LogisticsReport = {
  trips: number;
  daysWithTrips: number;
  deliveries: number; // paradas concluídas
  storeDeliveries: number; // concluídas em loja (sem as avulsas)
  skipped: number;
  completionRate: number | null; // % das paradas dos dias já encerrados que foram concluídas
  stopsPerTrip: number | null;
  stay: Measure;
  travel: Measure;
  tripDuration: Measure;
  byDay: DayPoint[];
  byMonth: MonthPoint[];
  byWeekday: WeekdayPoint[];
  byHour: HourPoint[];
  byDriver: DriverMetrics[];
  byStore: StoreMetrics[];
  byVehicle: VehicleMetrics[];
  busiestDay: DayPoint | null;
};

/** Todos os dias de `from` a `to` (inclusive), AAAA-MM-DD. */
export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 800; d = addDaysISO(d, 1)) days.push(d);
  return days;
}

function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    map.set(k, [...(map.get(k) ?? []), item]);
  }
  return map;
}

export function computeReport(input: { trips: MetricTrip[]; stops: MetricStop[]; from: string; to: string; today: string }): LogisticsReport {
  const { from, to, today } = input;
  const trips = input.trips.filter((t) => t.date >= from && t.date <= to);
  const tripIds = new Set(trips.map((t) => t.id));
  const stops = input.stops.filter((s) => tripIds.has(s.tripId));
  const stopsByTrip = groupBy(stops, (s) => s.tripId);
  const tripById = new Map(trips.map((t) => [t.id, t]));

  const done = stops.filter((s) => s.status === "done");
  const stays = done.map(stayMinutes).filter((m): m is number => m !== null);
  const travels = trips.flatMap((t) => travelMinutes(stopsByTrip.get(t.id) ?? []));
  const durations = trips.map((t) => tripMinutes(t, stopsByTrip.get(t.id) ?? [])).filter((m): m is number => m !== null);

  // dias já encerrados (antes de hoje): quanto das paradas planejadas foi concluído
  const closedStops = stops.filter((s) => (tripById.get(s.tripId)?.date ?? "9999") < today);
  const completionRate = closedStops.length === 0 ? null : Math.round((closedStops.filter((s) => s.status === "done").length / closedStops.length) * 100);

  // por dia (dias sem entrega entram zerados, para o gráfico mostrar os buracos)
  const doneByDate = groupBy(done, (s) => tripById.get(s.tripId)?.date as string);
  const tripsByDate = groupBy(trips, (t) => t.date);
  const byDay: DayPoint[] = eachDay(from, to).map((date) => ({
    date,
    deliveries: (doneByDate.get(date) ?? []).length,
    trips: (tripsByDate.get(date) ?? []).length,
  }));

  const monthMap = new Map<string, MonthPoint>();
  for (const day of byDay) {
    const month = day.date.slice(0, 7);
    const entry = monthMap.get(month) ?? { month, deliveries: 0, trips: 0 };
    entry.deliveries += day.deliveries;
    entry.trips += day.trips;
    monthMap.set(month, entry);
  }
  const byMonth = [...monthMap.values()].sort((a, b) => (a.month < b.month ? -1 : 1));

  const weekdays: Weekday[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const byWeekday: WeekdayPoint[] = weekdays.map((weekday) => {
    const days = byDay.filter((d) => d.deliveries > 0 && weekdayOfISODate(d.date) === weekday);
    const deliveries = days.reduce((sum, d) => sum + d.deliveries, 0);
    return { weekday, deliveries, days: days.length, average: days.length === 0 ? 0 : deliveries / days.length };
  });

  const hourCounts = new Map<number, number>();
  for (const s of done) if (s.arrivedAt) hourCounts.set(fortalezaHour(s.arrivedAt), (hourCounts.get(fortalezaHour(s.arrivedAt)) ?? 0) + 1);
  const hours = [...hourCounts.keys()];
  const firstHour = hours.length ? Math.min(...hours, 6) : 6;
  const lastHour = hours.length ? Math.max(...hours, 18) : 18;
  const byHour: HourPoint[] = [];
  for (let hour = firstHour; hour <= lastHour; hour++) byHour.push({ hour, arrivals: hourCounts.get(hour) ?? 0 });

  // por motorista
  const byDriver: DriverMetrics[] = [...groupBy(trips, (t) => t.driverId).entries()].map(([driverId, driverTrips]) => {
    const driverStops = driverTrips.flatMap((t) => stopsByTrip.get(t.id) ?? []);
    const driverDone = driverStops.filter((s) => s.status === "done");
    const driverStays = driverDone.map(stayMinutes).filter((m): m is number => m !== null);
    const driverTravels = driverTrips.flatMap((t) => travelMinutes(stopsByTrip.get(t.id) ?? []));
    let hoursWorked = 0;
    let deliveriesInMeasuredTrips = 0;
    const driverDurations: number[] = [];
    for (const t of driverTrips) {
      const own = stopsByTrip.get(t.id) ?? [];
      const minutes = tripMinutes(t, own);
      if (minutes === null) continue;
      driverDurations.push(minutes);
      hoursWorked += minutes / 60;
      deliveriesInMeasuredTrips += own.filter((s) => s.status === "done").length;
    }
    return {
      driverId,
      trips: driverTrips.length,
      daysWorked: new Set(driverTrips.map((t) => t.date)).size,
      deliveries: driverDone.length,
      skipped: driverStops.filter((s) => s.status === "skipped").length,
      stay: measure(driverStays),
      travel: measure(driverTravels),
      tripDuration: measure(driverDurations),
      deliveriesPerHour: hoursWorked > 0 ? deliveriesInMeasuredTrips / hoursWorked : null,
      distinctStores: new Set(driverDone.map((s) => s.storeId).filter(Boolean)).size,
    };
  });
  byDriver.sort((a, b) => b.deliveries - a.deliveries);

  // por loja (só as paradas que são lojas cadastradas)
  const byStore: StoreMetrics[] = [...groupBy(done.filter((s) => s.storeId), (s) => s.storeId as string).entries()].map(([storeId, visits]) => {
    const arrivals = visits
      .filter((s) => s.arrivedAt)
      .map((s) => {
        const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
          .format(new Date(s.arrivedAt as string))
          .split(":")
          .map(Number);
        return h * 60 + m;
      });
    return {
      storeId,
      name: visits[0].label,
      visits: visits.length,
      stay: measure(visits.map(stayMinutes).filter((m): m is number => m !== null)),
      averageArrivalMinutes: avg(arrivals),
    };
  });

  const byVehicle: VehicleMetrics[] = [...groupBy(trips, (t) => t.vehicleId).entries()].map(([vehicleId, vehicleTrips]) => ({
    vehicleId,
    trips: vehicleTrips.length,
    deliveries: vehicleTrips.flatMap((t) => stopsByTrip.get(t.id) ?? []).filter((s) => s.status === "done").length,
  }));
  byVehicle.sort((a, b) => b.deliveries - a.deliveries);

  const busiestDay = byDay.reduce<DayPoint | null>((best, d) => (d.deliveries > 0 && (!best || d.deliveries > best.deliveries) ? d : best), null);

  return {
    trips: trips.length,
    daysWithTrips: new Set(trips.filter((t) => (stopsByTrip.get(t.id) ?? []).length > 0).map((t) => t.date)).size,
    deliveries: done.length,
    storeDeliveries: done.filter((s) => s.storeId).length,
    skipped: stops.filter((s) => s.status === "skipped").length,
    completionRate,
    stopsPerTrip: trips.length === 0 ? null : stops.length / trips.length,
    stay: measure(stays),
    travel: measure(travels),
    tripDuration: measure(durations),
    byDay,
    byMonth,
    byWeekday,
    byHour,
    byDriver,
    byStore,
    byVehicle,
    busiestDay,
  };
}

/** Início do período escolhido na tela (7, 30, 90 dias ou tudo desde a primeira viagem). */
export function periodStart(period: "7" | "30" | "90" | "all", today: string, firstTripDate: string | null): string {
  if (period === "all") return firstTripDate ?? today;
  return addDaysISO(today, -(Number(period) - 1));
}

/** Data de hoje a partir de um instante (apoio para os testes). */
export const todayOf = (date: Date) => dateToFortalezaISO(date);
