import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { fortalezaDateISO, weekdayOfISODate } from "@/lib/dates";
import { byPosition, orderFixedStops, type FixedStop } from "@/lib/logistics/stops";
import { CARS, carName, carOrder } from "@/lib/logistics/cars";
import type {
  DeliveryRoute,
  LogisticsCar,
  LogisticsDriver,
  LogisticsStop,
  LogisticsTrip,
  LogisticsVehicle,
  Store,
  StoreDeliveryDay,
} from "@/lib/types/database.types";

type Admin = ReturnType<typeof createAdminClient>;

/** A Logística só considera as rotas da Fábrica Osório de Paiva. */
export async function osorioRoutes(admin: Admin): Promise<DeliveryRoute[]> {
  const { data: unit } = await admin.from("production_units").select("id").eq("slug", "osorio-de-paiva").maybeSingle();
  if (!unit) return [];
  const { data } = await admin.from("delivery_routes").select("*").eq("unit_id", unit.id).order("name");
  return (data ?? []) as DeliveryRoute[];
}

/** As lojas ativas de uma rota. */
export async function routeStores(admin: Admin, routeId: string): Promise<Pick<Store, "id" | "name">[]> {
  const { data } = await admin.from("stores").select("id, name").eq("route_id", routeId).eq("active", true).order("name");
  return (data ?? []) as Pick<Store, "id" | "name">[];
}

/** As lojas ativas de todas as rotas da Osório (as que uma rota extra pode visitar). */
export async function osorioStores(admin: Admin): Promise<Pick<Store, "id" | "name">[]> {
  const routes = await osorioRoutes(admin);
  if (routes.length === 0) return [];
  const { data } = await admin.from("stores").select("id, name").in("route_id", routes.map((r) => r.id)).eq("active", true).order("name");
  return (data ?? []) as Pick<Store, "id" | "name">[];
}

/** As paradas da rota fixa de um dia da semana, na ordem de Rotas (só leitura: nada em Rotas é alterado). */
export async function fixedStopsOfRoute(admin: Admin, routeId: string, dateISO: string): Promise<FixedStop[]> {
  const stores = await routeStores(admin, routeId);
  if (stores.length === 0) return [];
  const { data: days } = await admin
    .from("store_delivery_days")
    .select("*")
    .eq("weekday", weekdayOfISODate(dateISO))
    .in("store_id", stores.map((s) => s.id));
  const nameById = new Map(stores.map((s) => [s.id, s.name]));
  return orderFixedStops(
    ((days ?? []) as StoreDeliveryDay[]).map((d) => ({
      store_id: d.store_id,
      name: nameById.get(d.store_id) ?? "?",
      period: d.period,
      position: d.position,
    }))
  );
}

/** As paradas de um carro num dia da semana, na ordem da aba "Todas as marcas" de Rotas (só leitura). */
export async function fixedStopsOfCar(admin: Admin, car: number, dateISO: string): Promise<FixedStop[]> {
  const stores = await osorioStores(admin);
  if (stores.length === 0) return [];
  const { data: days } = await admin
    .from("store_delivery_days")
    .select("*")
    .eq("weekday", weekdayOfISODate(dateISO))
    .eq("car", car)
    .in("store_id", stores.map((s) => s.id));
  const nameById = new Map(stores.map((s) => [s.id, s.name]));
  return orderFixedStops(
    ((days ?? []) as StoreDeliveryDay[]).map((d) => ({
      store_id: d.store_id,
      name: nameById.get(d.store_id) ?? "?",
      period: d.period,
      position: carOrder(d),
    }))
  );
}

/** Grava as paradas da rota fixa numa viagem (a pré-montagem). */
export async function insertFixedStops(admin: Admin, tripId: string, fixed: FixedStop[]) {
  if (fixed.length === 0) return;
  await admin.from("logistics_stops").insert(
    fixed.map((s, index) => ({ trip_id: tripId, store_id: s.store_id, period: s.period, position: index }))
  );
}

/**
 * Pré-monta a rota do dia: para cada carro que tem paradas naquele dia da semana e ainda não tem viagem, cria a viagem
 * com as paradas, o motorista e o veículo fixos do carro. Só de hoje em diante (dias passados mostram o que já existia).
 * A viagem criada é uma cópia: depois disso editar a viagem não toca nas rotas fixas.
 * Carros que o administrador excluiu daquele dia (logistics_dismissed_trips) não são montados de novo.
 */
export async function ensureDayTrips(admin: Admin, dateISO: string) {
  if (dateISO < fortalezaDateISO()) return;
  const { data } = await admin.from("logistics_trips").select("*").eq("trip_date", dateISO);
  const trips = (data ?? []) as LogisticsTrip[];

  // um dia montado antes das rotas por carro tem uma viagem por marca: se alguém já mexeu nela (motorista, veículo ou
  // andamento), o dia fica como está; se não, ela dá lugar às viagens dos carros
  const byBrand = trips.filter((t) => t.route_id);
  if (byBrand.length > 0) {
    const ids = byBrand.map((t) => t.id);
    const { data: moved } = await admin.from("logistics_stops").select("id").in("trip_id", ids).neq("status", "pending").limit(1);
    if ((moved ?? []).length > 0 || byBrand.some((t) => t.started_at || t.driver_id || t.vehicle_id)) return;
    await admin.from("logistics_trips").delete().in("id", ids);
  }

  const [{ data: dismissed }, { data: cars }] = await Promise.all([
    admin.from("logistics_dismissed_trips").select("car").eq("trip_date", dateISO),
    admin.from("logistics_cars").select("*"),
  ]);
  const dismissedCars = new Set(((dismissed ?? []) as { car: number | null }[]).map((d) => d.car));
  for (const car of CARS) {
    if (dismissedCars.has(car) || trips.some((t) => t.car === car)) continue;
    const fixed = await fixedStopsOfCar(admin, car, dateISO);
    if (fixed.length === 0) continue;
    const defaults = ((cars ?? []) as LogisticsCar[]).find((c) => c.car === car);
    // duas pessoas abrindo o dia ao mesmo tempo: a restrição (data, carro) deixa só uma criar
    const { data: created } = await admin
      .from("logistics_trips")
      .upsert(
        {
          trip_date: dateISO,
          car,
          name: carName(car),
          route_id: null,
          driver_id: defaults?.driver_id ?? null,
          vehicle_id: defaults?.vehicle_id ?? null,
        },
        { onConflict: "trip_date,car", ignoreDuplicates: true }
      )
      .select("id");
    if (created && created.length > 0) await insertFixedStops(admin, created[0].id as string, fixed);
  }
}

export type DayStop = LogisticsStop & { name: string };
export type DayTrip = {
  trip: LogisticsTrip;
  routeName: string;
  stops: DayStop[];
  driver: LogisticsDriver | null;
  vehicle: LogisticsVehicle | null;
};

/** Carros que o administrador tirou deste dia (podem ser restaurados). */
export async function dismissedCars(admin: Admin, dateISO: string): Promise<{ car: number; name: string }[]> {
  const { data } = await admin.from("logistics_dismissed_trips").select("car").eq("trip_date", dateISO);
  const cars = new Set(((data ?? []) as { car: number | null }[]).map((d) => d.car));
  return CARS.filter((car) => cars.has(car)).map((car) => ({ car, name: carName(car) }));
}

const tripRank = (trip: LogisticsTrip) => (trip.car ? 0 : trip.route_id ? 1 : 2);

/** Tudo do dia: viagens com paradas, motorista e veículo, mais as listas para escolher. */
export async function loadDay(admin: Admin, dateISO: string) {
  const routes = await osorioRoutes(admin);
  const routeIds = routes.map((r) => r.id);

  const [{ data: trips }, { data: drivers }, { data: vehicles }] = await Promise.all([
    routeIds.length
      ? admin.from("logistics_trips").select("*").eq("trip_date", dateISO).or(`route_id.in.(${routeIds.join(",")}),route_id.is.null`)
      : admin.from("logistics_trips").select("*").eq("trip_date", dateISO).is("route_id", null),
    admin.from("logistics_drivers").select("*").order("name"),
    admin.from("logistics_vehicles").select("*").order("name"),
  ]);
  const tripList = (trips ?? []) as LogisticsTrip[];
  const driverList = (drivers ?? []) as LogisticsDriver[];
  const vehicleList = (vehicles ?? []) as LogisticsVehicle[];

  const { data: stops } = tripList.length
    ? await admin.from("logistics_stops").select("*").in("trip_id", tripList.map((t) => t.id))
    : { data: [] as LogisticsStop[] };
  const stopList = (stops ?? []) as LogisticsStop[];

  const storeIds = [...new Set(stopList.map((s) => s.store_id).filter((id): id is string => !!id))];
  const { data: stores } = storeIds.length
    ? await admin.from("stores").select("id, name").in("id", storeIds)
    : { data: [] as Pick<Store, "id" | "name">[] };
  const storeName = new Map(((stores ?? []) as Pick<Store, "id" | "name">[]).map((s) => [s.id, s.name]));

  const routeName = new Map(routes.map((r) => [r.id, r.name]));
  const driverById = new Map(driverList.map((d) => [d.id, d]));
  const vehicleById = new Map(vehicleList.map((v) => [v.id, v]));

  const dayTrips: DayTrip[] = tripList
    .map((trip) => ({
      trip,
      routeName: trip.route_id ? (routeName.get(trip.route_id) ?? "Rota") : (trip.name ?? (trip.car ? carName(trip.car) : "Rota extra")),
      stops: byPosition(stopList.filter((s) => s.trip_id === trip.id)).map((s) => ({
        ...s,
        name: s.store_id ? (storeName.get(s.store_id) ?? "Loja") : (s.label ?? "Parada avulsa"),
      })),
      driver: trip.driver_id ? (driverById.get(trip.driver_id) ?? null) : null,
      vehicle: trip.vehicle_id ? (vehicleById.get(trip.vehicle_id) ?? null) : null,
    }))
    // os carros primeiro, depois as antigas por marca e por fim as extras (na ordem em que foram criadas)
    .sort(
      (a, b) =>
        tripRank(a.trip) - tripRank(b.trip) ||
        (a.trip.car ?? 0) - (b.trip.car ?? 0) ||
        (a.trip.route_id ? a.routeName.localeCompare(b.routeName) : a.trip.created_at.localeCompare(b.trip.created_at))
    );

  return { routes, trips: dayTrips, drivers: driverList, vehicles: vehicleList };
}
