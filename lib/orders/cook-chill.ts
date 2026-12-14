import { dateToFortalezaISO, weekdayOfISODate } from "@/lib/dates";
import { nextDeliveryDate } from "@/lib/delivery-schedule";
import type { Weekday } from "@/lib/types/database.types";

export const COOK_CHILL_LABEL = "Cook & Chill (proteínas do almoço)";

type DeliveryDayMark = { weekday: Weekday; cook_chill?: boolean | null };

/**
 * A loja (da Fábrica Osório) recebe Cook & Chill na entrega que cai neste dia da semana?
 * Loja sem nenhum dia marcado continua como antes (recebe em todas as entregas) até alguém marcar a panelinha.
 */
export function storeReceivesCookChill(days: DeliveryDayMark[], deliveryWeekday: Weekday | null | undefined): boolean {
  if (!days.some((d) => d.cook_chill)) return true;
  if (!deliveryWeekday) return true;
  return days.some((d) => d.cook_chill && d.weekday === deliveryWeekday);
}

/** Próxima entrega com Cook & Chill da loja (para avisar quando a entrega atual não tem). */
export function nextCookChillDelivery(
  days: DeliveryDayMark[],
  now: Date = new Date()
): { date: string; weekday: Weekday } | null {
  const marked = days.filter((d) => d.cook_chill).map((d) => d.weekday);
  if (marked.length === 0) return null;
  const todayISO = dateToFortalezaISO(now);
  const date = marked.map((weekday) => nextDeliveryDate(todayISO, weekday)).sort()[0];
  return { date, weekday: weekdayOfISODate(date) };
}
