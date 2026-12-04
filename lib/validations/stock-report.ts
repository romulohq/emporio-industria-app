import { z } from "zod";

export const stockReportRowSchema = z.object({
  product_id: z.string().uuid(),
  quantity_reported: z.coerce.number().min(0, "Não pode ser negativo"),
});

/** Unidades que só se contam inteiras (um pacote não vem em pedaços): 1, 2, 3... nunca 0,5. */
export function isWholeUnit(unit: string): boolean {
  return ["pct", "pcts", "pacote", "pacotes"].includes(unit.trim().toLowerCase());
}

export type StockReportRow = z.infer<typeof stockReportRowSchema>;
