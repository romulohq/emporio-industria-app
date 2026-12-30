/** A grade semanal de Rotas em memória: o que a tela mostra e o que vai para o servidor ao salvar. */
import { WEEKDAY_ORDER, PERIOD_ORDER } from "@/lib/format/labels";
import { CARS, carOrder } from "@/lib/logistics/cars";
import type { DeliveryPeriod, Weekday } from "@/lib/types/database.types";
import type { ScheduleEntry } from "@/lib/validations/delivery-schedule";

export type DaySchedule = Record<DeliveryPeriod, string[]>;
type WeekSchedule = Record<Weekday, DaySchedule>;
/** Uma grade por carro na aba "Todas as marcas"; nas outras abas existe só a grade 1. */
export type Groups = Record<number, WeekSchedule>;
export type InitialEntry = Omit<ScheduleEntry, "car_position"> & { car_position?: number | null };

function emptyWeek(): WeekSchedule {
  const week = {} as WeekSchedule;
  for (const day of WEEKDAY_ORDER) week[day] = { morning: [], afternoon: [] };
  return week;
}

export function buildGroups(entries: InitialEntry[], byCar: boolean, nameOf: (id: string) => string): Groups {
  const groups: Groups = {};
  for (const car of byCar ? CARS : [1]) {
    const week = emptyWeek();
    const mine = entries.filter((e) => !byCar || (e.car ?? 1) === car);
    const order = (e: InitialEntry) => (byCar ? carOrder(e) : e.position);
    for (const entry of [...mine].sort((a, b) => order(a) - order(b) || nameOf(a.store_id).localeCompare(nameOf(b.store_id)))) {
      week[entry.weekday][entry.period].push(entry.store_id);
    }
    groups[car] = week;
  }
  return groups;
}

export function cookChillKeys(entries: InitialEntry[]) {
  return new Set(entries.filter((e) => e.cook_chill).map((e) => `${e.weekday}:${e.store_id}`));
}

/** O que vai para o servidor. Com carros, `position` segue a ordem dos carros, para as abas das marcas acompanharem. */
export function toEntries(groups: Groups, byCar: boolean, cookChill: Set<string>): ScheduleEntry[] {
  const entries: ScheduleEntry[] = [];
  for (const day of WEEKDAY_ORDER) {
    for (const period of PERIOD_ORDER) {
      let position = 0;
      for (const car of byCar ? CARS : [1]) {
        groups[car][day][period].forEach((storeId, index) => {
          entries.push({
            store_id: storeId,
            weekday: day,
            period,
            position: position++,
            cook_chill: cookChill.has(`${day}:${storeId}`),
            ...(byCar ? { car, car_position: index } : {}),
          });
        });
      }
    }
  }
  return entries;
}
