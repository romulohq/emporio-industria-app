import { z } from "zod";

export const weekdaySchema = z.enum([
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
]);

export const scheduleEntrySchema = z.object({
  store_id: z.string().uuid(),
  weekday: weekdaySchema,
  period: z.enum(["morning", "afternoon"]),
  position: z.number().int().min(0),
  /** dia em que a loja recebe o Cook & Chill (proteínas) */
  cook_chill: z.boolean().default(false),
  /** só a aba "Todas as marcas" manda estes dois; as abas de cada marca não mexem no carro */
  car: z.number().int().min(1).max(2).optional(),
  car_position: z.number().int().min(0).optional(),
});

export const scheduleSchema = z.array(scheduleEntrySchema);

export type ScheduleEntry = z.infer<typeof scheduleEntrySchema>;

export const storeWeekdaysSchema = z.object({
  store_id: z.string().uuid(),
  weekdays: z.array(weekdaySchema),
});

export const routeImpactGroupSchema = z.object({
  sector_id: z.string().uuid(),
  delivery_date: z.string().min(1),
});

export type RouteImpactGroup = z.infer<typeof routeImpactGroupSchema>;

export const applyRouteImpactSchema = z.object({
  unit_id: z.string().uuid(),
  sector_ids: z.array(z.string().uuid()).min(1),
  delivery_dates: z.array(z.string().min(1)).min(1),
});
