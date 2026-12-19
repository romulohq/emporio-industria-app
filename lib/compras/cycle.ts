import { addDaysISO, weekdayOfISODate } from "@/lib/dates";
import type { PurchaseIncidentKind, PurchaseIncidentResolution, PurchaseStatus, Weekday } from "@/lib/types/database.types";
import { dueDate, isLate } from "@/lib/compras/purchases";

/** Dias da semana em que a compra pode ser programada (o fim de semana não entra). */
export const PURCHASE_DAYS: { value: Weekday; label: string }[] = [
  { value: "monday", label: "Segunda-feira" },
  { value: "tuesday", label: "Terça-feira" },
  { value: "wednesday", label: "Quarta-feira" },
  { value: "thursday", label: "Quinta-feira" },
  { value: "friday", label: "Sexta-feira" },
  { value: "saturday", label: "Sábado" },
  { value: "sunday", label: "Domingo" },
];

export function isWeekday(value: unknown): value is Weekday {
  return PURCHASE_DAYS.some((d) => d.value === value);
}

export function purchaseDayLabel(day: Weekday): string {
  return PURCHASE_DAYS.find((d) => d.value === day)?.label ?? day;
}

/** O dia de compra mais recente até hoje (hoje, se hoje for o dia de compra). */
export function lastPurchaseDay(today: string, weekday: Weekday): string {
  for (let back = 0; back < 7; back += 1) {
    const day = addDaysISO(today, -back);
    if (weekdayOfISODate(day) === weekday) return day;
  }
  return today;
}

/**
 * Já passou o dia de compra desde o último ciclo? Então a compra nova está liberada e o relatório pede "Iniciar compras".
 * Sem dia de compra configurado, o recurso fica desligado (nunca pede).
 */
export function cycleIsDue(latestCycleDate: string | null, today: string, weekday: Weekday | null): boolean {
  if (!weekday) return false;
  return latestCycleDate === null || latestCycleDate < lastPurchaseDay(today, weekday);
}

export type IncidentSource = {
  status: PurchaseStatus;
  expectedDate: string | null;
  purchaseDate: string;
  quantity: number | null;
  receivedQuantity: number | null;
};

/** A incidência de um item de compra (null quando está tudo certo): não entregue, faltou ou chegou a menos. */
export function incidentKind(item: IncidentSource, today: string): PurchaseIncidentKind | null {
  if (item.status === "faltou") return "faltou";
  if (item.status === "aguardando") return isLate(item, today) ? "nao_entregue" : null;
  if (item.quantity !== null && item.receivedQuantity !== null && item.receivedQuantity < item.quantity) return "chegou_menos";
  return null;
}

/** O que ainda precisa ser comprado do item: o pedido todo, ou só a diferença quando chegou a menos (null sem quantidade). */
export function pendingQuantity(kind: PurchaseIncidentKind, quantity: number | null, received: number | null): number | null {
  if (quantity === null) return null;
  if (kind === "chegou_menos" && received !== null) return Math.max(0, Math.round((quantity - received) * 1000) / 1000);
  return quantity;
}

/** As devolutivas que fazem sentido para cada tipo de incidência. */
export function resolutionsFor(kind: PurchaseIncidentKind): PurchaseIncidentResolution[] {
  if (kind === "nao_entregue") return ["recomprar", "trocar_fornecedor", "ainda_chega", "ja_chegou", "cancelar"];
  if (kind === "faltou") return ["recomprar", "trocar_fornecedor", "ainda_chega", "cancelar"];
  return ["recomprar", "trocar_fornecedor", "cancelar"];
}

export const KIND_LABEL: Record<PurchaseIncidentKind, string> = {
  nao_entregue: "Não entregue",
  faltou: "Faltou",
  chegou_menos: "Chegou a menos",
};

export function resolutionLabel(resolution: PurchaseIncidentResolution, kind: PurchaseIncidentKind): string {
  switch (resolution) {
    case "recomprar":
      return kind === "chegou_menos" ? "Comprar a diferença neste pedido" : "Comprar de novo neste pedido";
    case "trocar_fornecedor":
      return "Comprar de outro fornecedor";
    case "ainda_chega":
      return "Ainda vai chegar";
    case "ja_chegou":
      return "Já chegou";
    case "cancelar":
      return kind === "chegou_menos" ? "Aceitar o que chegou" : "Não preciso mais";
  }
}

export { dueDate };
