import { addDaysISO, dateToFortalezaISO, weekdayOfISODate, zonedInstant } from "@/lib/dates";
import { WEEKDAY_ORDER } from "@/lib/format/labels";
import type { Weekday } from "@/lib/types/database.types";

/**
 * Single source of truth for the delivery / production / stock-report timing
 * rule. Everything is derived from the delivery date D:
 *
 *   production day = D-1, except there is no production on Sunday, so a
 *                    Monday delivery is produced on Saturday morning (D-2)
 *   send deadline  = the day before the production day, at 23:59
 *                    (America/Fortaleza, never UTC)
 *   order generated = on the production day
 *
 * Fábrica Osório de Paiva ("osorio" rule): the factory is closed on the weekend, so there is no
 * separation (production) on Saturday or Sunday. A Monday delivery is separated on the Monday morning
 * itself and its orders may be sent until Sunday 23:59 (not late). The other days keep D-1.
 */
export const SEND_DEADLINE_TIME = "23:59";

/** Which factory's calendar applies: Rui Barbosa (default) or Osório de Paiva. */
export type ScheduleRule = "rui" | "osorio";

const NO_PRODUCTION_WEEKDAY: Weekday = "sunday";

function weekdayIndex(weekday: Weekday): number {
  return WEEKDAY_ORDER.indexOf(weekday);
}

/** The day the order is generated and the production happens for a delivery date. */
export function productionDateForDelivery(deliveryDateISO: string, rule: ScheduleRule = "rui"): string {
  const dayBefore = addDaysISO(deliveryDateISO, -1);
  if (rule === "osorio") {
    // fábrica fechada no fim de semana: entrega de segunda é separada na própria segunda de manhã;
    // entrega de domingo (se houver) é separada na sexta
    const weekday = weekdayOfISODate(dayBefore);
    if (weekday === "sunday") return deliveryDateISO;
    if (weekday === "saturday") return addDaysISO(dayBefore, -1);
    return dayBefore;
  }
  return weekdayOfISODate(dayBefore) === NO_PRODUCTION_WEEKDAY ? addDaysISO(dayBefore, -1) : dayBefore;
}

/** The last day (until 23:59) a store may send its stock report for a delivery date. */
export function sendDeadlineDateForDelivery(deliveryDateISO: string, rule: ScheduleRule = "rui"): string {
  return addDaysISO(productionDateForDelivery(deliveryDateISO, rule), -1);
}

/** The exact submission deadline instant (23:59 America/Fortaleza) for a delivery date. */
export function sendDeadlineForDelivery(deliveryDateISO: string, rule: ScheduleRule = "rui"): Date {
  return zonedInstant(sendDeadlineDateForDelivery(deliveryDateISO, rule), SEND_DEADLINE_TIME);
}

/** Weekday-level view of the same rule, for screens that only know a store's delivery weekday. */
export function productionWeekdayForDelivery(deliveryWeekday: Weekday, rule: ScheduleRule = "rui"): Weekday {
  if (rule === "osorio" && deliveryWeekday === "monday") return "monday";
  let index = (weekdayIndex(deliveryWeekday) - 1 + 7) % 7;
  if (rule === "osorio" && WEEKDAY_ORDER[index] === "saturday") index = (index - 1 + 7) % 7;
  else if (rule === "rui" && WEEKDAY_ORDER[index] === NO_PRODUCTION_WEEKDAY) index = (index - 1 + 7) % 7;
  return WEEKDAY_ORDER[index];
}

export function sendWeekdayForDelivery(deliveryWeekday: Weekday, rule: ScheduleRule = "rui"): Weekday {
  const productionIndex = weekdayIndex(productionWeekdayForDelivery(deliveryWeekday, rule));
  return WEEKDAY_ORDER[(productionIndex - 1 + 7) % 7];
}

/** Delivery dates whose orders are generated (and produced) on `productionDateISO`. */
export function deliveryDatesProducedOn(productionDateISO: string, rule: ScheduleRule = "rui"): string[] {
  // Osório: a entrega de segunda é separada na própria segunda (mesmo dia)
  return (rule === "osorio" ? [0, 1, 2] : [1, 2])
    .map((offset) => addDaysISO(productionDateISO, offset))
    .filter((deliveryDate) => productionDateForDelivery(deliveryDate, rule) === productionDateISO);
}

/** Future deliveries whose production day has already started (today or earlier). */
export function deliveryDatesInProduction(todayISO: string, rule: ScheduleRule = "rui"): string[] {
  // Osório: a entrega de hoje (segunda) já está em separação desde o começo da manhã
  return (rule === "osorio" ? [0, 1, 2] : [1, 2])
    .map((offset) => addDaysISO(todayISO, offset))
    .filter((deliveryDate) => productionDateForDelivery(deliveryDate, rule) <= todayISO);
}

/** Next date, strictly after today, that falls on `weekday` — a report is always prep for a future delivery. */
export function nextDeliveryDate(todayISO: string, weekday: Weekday): string {
  const diff = (weekdayIndex(weekday) - weekdayIndex(weekdayOfISODate(todayISO)) + 7) % 7 || 7;
  return addDaysISO(todayISO, diff);
}

/** True when the cycle's send deadline has already passed (a report sent now is late, but still accepted). */
export function isCycleLate(cycle: { deadline: Date }, now: Date = new Date()): boolean {
  return now.getTime() > cycle.deadline.getTime();
}

export type CurrentCycle = {
  deliveryDate: string;
  deliveryWeekday: Weekday;
  productionDate: string;
  sendDate: string;
  sendWeekday: Weekday;
  deadlineTime: string;
  deadline: Date;
};

/**
 * Picks the store's currently-open delivery cycle: among its delivery
 * weekdays, the one whose delivery date is soonest (strictly after today). A
 * submission still targets that cycle even if its deadline has passed — it is
 * simply late, not attributed to next week's occurrence. Returns null if the
 * store has no delivery days configured.
 */
export function computeCurrentCycle(deliveryWeekdays: Weekday[], now: Date = new Date(), rule: ScheduleRule = "rui"): CurrentCycle | null {
  const todayISO = dateToFortalezaISO(now);
  const deliveryDates = deliveryWeekdays.map((weekday) => nextDeliveryDate(todayISO, weekday));
  if (deliveryDates.length === 0) return null;

  const deliveryDate = deliveryDates.sort()[0];
  const sendDate = sendDeadlineDateForDelivery(deliveryDate, rule);

  return {
    deliveryDate,
    deliveryWeekday: weekdayOfISODate(deliveryDate),
    productionDate: productionDateForDelivery(deliveryDate, rule),
    sendDate,
    sendWeekday: weekdayOfISODate(sendDate),
    deadlineTime: SEND_DEADLINE_TIME,
    deadline: sendDeadlineForDelivery(deliveryDate, rule),
  };
}
