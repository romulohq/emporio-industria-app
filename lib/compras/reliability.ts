import { dueDate } from "@/lib/compras/purchases";
import type { PurchaseIncidentKind, PurchaseIncidentResolution, PurchaseStatus } from "@/lib/types/database.types";

/** Um item de compra finalizada, como o relatório de confiabilidade o lê. */
export type ReliabilityItem = {
  id: string;
  supplierId: string | null;
  supplierName: string;
  purchaseDate: string;
  expectedDate: string | null;
  status: PurchaseStatus;
  quantity: number | null;
  receivedQuantity: number | null;
  /** dia (AAAA-MM-DD) em que o recebimento foi registrado */
  receivedDate: string | null;
};

/** A devolutiva registrada para um item (incidência). */
export type ReliabilityIncident = {
  itemId: string | null;
  kind: PurchaseIncidentKind;
  resolution: PurchaseIncidentResolution;
  daysLate: number | null;
};

export type ItemOutcome = "no_prazo" | "atrasou" | "faltou" | "em_atraso" | "aguardando";

export type SupplierReliability = {
  supplierId: string | null;
  supplierName: string;
  /** itens já avaliados (tudo menos o que ainda está dentro do prazo) */
  evaluated: number;
  onTime: number;
  late: number;
  missed: number;
  /** itens que chegaram em quantidade menor que a pedida */
  partial: number;
  /** itens ainda aguardando com a previsão vencida */
  overdueNow: number;
  /** % dos itens avaliados que chegaram no prazo (null: ainda sem itens avaliados) */
  onTimeRate: number | null;
  /** média de dias de atraso entre os que atrasaram */
  avgLateDays: number | null;
  /** média real de dias entre o pedido e a chegada (conta o dia do pedido como 1, igual ao prazo do relatório) */
  avgActualDays: number | null;
  /** quantas devolutivas "comprar de outro fornecedor" esse fornecedor causou */
  switchedAway: number;
  /** quantas incidências foram registradas para esse fornecedor */
  incidents: number;
};

export type ReliabilityTier = "confiavel" | "atencao" | "critico" | "sem_dados";

/** Poucos itens avaliados não dão para julgar o fornecedor. */
export const MIN_EVALUATED = 3;

export function tierOf(rate: number | null, evaluated: number): ReliabilityTier {
  if (rate === null || evaluated < MIN_EVALUATED) return "sem_dados";
  if (rate >= 90) return "confiavel";
  if (rate >= 70) return "atencao";
  return "critico";
}

export const TIER_LABEL: Record<ReliabilityTier, string> = {
  confiavel: "Confiável",
  atencao: "Atenção",
  critico: "Crítico",
  sem_dados: "Poucos dados",
};

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * Como cada item se saiu. A devolutiva manda quando existe: um "não entregue" registrado é atraso mesmo que o
 * recebimento tenha sido lançado depois (o dia do lançamento não é o dia em que a mercadoria chegou).
 */
export function itemOutcome(
  item: ReliabilityItem,
  incident: ReliabilityIncident | undefined,
  today: string
): { outcome: ItemOutcome; lateDays: number } {
  const due = dueDate(item);
  if (incident?.kind === "nao_entregue") {
    if (item.status === "faltou") return { outcome: "faltou", lateDays: 0 };
    return { outcome: "atrasou", lateDays: Math.max(1, incident.daysLate ?? 1) };
  }
  if (incident?.kind === "faltou" || item.status === "faltou") return { outcome: "faltou", lateDays: 0 };
  if (item.status === "aguardando") return due < today ? { outcome: "em_atraso", lateDays: daysBetween(due, today) } : { outcome: "aguardando", lateDays: 0 };
  const lateDays = item.receivedDate ? Math.max(0, daysBetween(due, item.receivedDate)) : 0;
  return lateDays > 0 ? { outcome: "atrasou", lateDays } : { outcome: "no_prazo", lateDays: 0 };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Agrega os itens por fornecedor (do pior para o melhor desempenho; sem dados por último). */
export function supplierReliability(items: ReliabilityItem[], incidents: ReliabilityIncident[], today: string): SupplierReliability[] {
  const byItem = new Map<string, ReliabilityIncident>();
  for (const i of incidents) if (i.itemId) byItem.set(i.itemId, i);

  type Acc = SupplierReliability & { lateDaysSum: number; actualSum: number; actualCount: number };
  const acc = new Map<string, Acc>();
  const get = (item: ReliabilityItem): Acc => {
    const key = item.supplierId ?? `nome:${item.supplierName}`;
    let a = acc.get(key);
    if (!a) {
      a = {
        supplierId: item.supplierId,
        supplierName: item.supplierName,
        evaluated: 0,
        onTime: 0,
        late: 0,
        missed: 0,
        partial: 0,
        overdueNow: 0,
        onTimeRate: null,
        avgLateDays: null,
        avgActualDays: null,
        switchedAway: 0,
        incidents: 0,
        lateDaysSum: 0,
        actualSum: 0,
        actualCount: 0,
      };
      acc.set(key, a);
    }
    return a;
  };

  for (const item of items) {
    const a = get(item);
    const incident = byItem.get(item.id);
    if (incident) {
      a.incidents += 1;
      if (incident.resolution === "trocar_fornecedor") a.switchedAway += 1;
    }
    const { outcome, lateDays } = itemOutcome(item, incident, today);
    if (outcome === "aguardando") continue;
    a.evaluated += 1;
    if (outcome === "no_prazo") a.onTime += 1;
    else if (outcome === "atrasou") {
      a.late += 1;
      a.lateDaysSum += lateDays;
    } else if (outcome === "faltou") a.missed += 1;
    else {
      // ainda aguardando e já vencido: conta como atraso (o recebimento pode piorar ou resolver)
      a.overdueNow += 1;
      a.late += 1;
      a.lateDaysSum += lateDays;
    }
    if (item.status === "recebido" && item.quantity !== null && item.receivedQuantity !== null && item.receivedQuantity < item.quantity) a.partial += 1;
    // o prazo real só vale quando o dia da chegada é confiável (recebido, sem devolutiva de atraso)
    if (item.status === "recebido" && item.receivedDate && !incident) {
      a.actualSum += daysBetween(item.purchaseDate, item.receivedDate) + 1;
      a.actualCount += 1;
    }
  }

  const out: SupplierReliability[] = [...acc.values()].map(({ lateDaysSum, actualSum, actualCount, ...a }) => ({
    ...a,
    onTimeRate: a.evaluated > 0 ? Math.round((a.onTime / a.evaluated) * 100) : null,
    avgLateDays: a.late > 0 ? round1(lateDaysSum / a.late) : null,
    avgActualDays: actualCount > 0 ? round1(actualSum / actualCount) : null,
  }));

  return out.sort((x, y) => {
    const dx = x.evaluated < MIN_EVALUATED ? 1 : 0;
    const dy = y.evaluated < MIN_EVALUATED ? 1 : 0;
    if (dx !== dy) return dx - dy;
    return (x.onTimeRate ?? 101) - (y.onTimeRate ?? 101) || x.supplierName.localeCompare(y.supplierName, "pt-BR");
  });
}

/** Prazo sugerido para o fornecedor: a média real de dias, arredondada para cima (null: sem base). */
export function suggestedLeadDays(r: Pick<SupplierReliability, "avgActualDays">): number | null {
  if (r.avgActualDays === null) return null;
  return Math.min(30, Math.max(1, Math.ceil(r.avgActualDays)));
}
