import { addDaysISO } from "@/lib/dates";
import { isLate, type ReceivingItem } from "@/lib/compras/purchases";

/** Matéria-prima zerada: a contagem mais recente do item é 0 (item nunca contado não entra: não se sabe o estoque). */
export type ZeroedMaterial = { id: string; name: string; unit: string; position: number; countDate: string };

export function zeroedMaterials(
  materials: { id: string; name: string; unit: string; position: number }[],
  /** contagens de qualquer dia, em qualquer ordem */
  counts: { material_id: string; quantity: number; count_date: string }[]
): ZeroedMaterial[] {
  const last = new Map<string, { quantity: number; date: string }>();
  for (const c of counts) {
    const cur = last.get(c.material_id);
    if (!cur || c.count_date > cur.date) last.set(c.material_id, { quantity: Number(c.quantity), date: c.count_date });
  }
  return materials
    .filter((m) => last.get(m.id)?.quantity === 0)
    .map((m) => ({ ...m, countDate: last.get(m.id)!.date }))
    .sort((a, b) => a.position - b.position);
}

/** Dias após a compra em que um item atrasado passa a gerar alerta no painel (48 horas completas depois do dia da compra). */
export const ALERT_AFTER_PURCHASE_DAYS = 3;

/**
 * Alerta no painel: o item está em atraso (passou do dia previsto) e já se passaram 2 dias inteiros depois do dia da compra.
 * Ex.: comprou na segunda, quarta ainda não chegou, na quinta o alerta liga. O Recebimento segue mostrando qualquer atraso.
 */
export function shouldAlertLate(item: Pick<ReceivingItem, "status" | "expectedDate" | "purchaseDate">, today: string): boolean {
  return isLate(item, today) && addDaysISO(item.purchaseDate, ALERT_AFTER_PURCHASE_DAYS) <= today;
}
