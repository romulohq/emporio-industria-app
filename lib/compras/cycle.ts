import type { PurchaseIncidentKind, PurchaseIncidentResolution, PurchaseStatus } from "@/lib/types/database.types";
import { dueDate, isLate } from "@/lib/compras/purchases";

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
      return kind === "chegou_menos" ? "Refazer a diferença (mesmo fornecedor)" : "Pedido será refeito (mesmo fornecedor)";
    case "trocar_fornecedor":
      return kind === "chegou_menos" ? "Refazer a diferença (outro fornecedor)" : "Pedido será refeito (outro fornecedor)";
    case "ainda_chega":
      return "Continuar aguardando";
    case "ja_chegou":
      return "Já chegou";
    case "cancelar":
      return kind === "chegou_menos" ? "Cancelar o restante" : "Pedido cancelado";
  }
}

export type RedoDecision = {
  materialId: string;
  supplierId: string | null;
  resolution: PurchaseIncidentResolution;
  kind: PurchaseIncidentKind;
  orderedQuantity: number | null;
  receivedQuantity: number | null;
  unit: string | null;
  resolvedAt: string;
};

/**
 * Os "pedido será refeito" que ainda não foram comprados de novo, um por item (vale a decisão mais recente), já no
 * formato da lista de trabalho do Relatório de compras. `reordered` são os itens enviados ao Recebimento desde então.
 */
export function pendingRedo(decisions: RedoDecision[], reordered: { materialId: string; finalizedAt: string }[]) {
  const time = (iso: string) => new Date(iso).getTime();
  const latest = new Map<string, RedoDecision>();
  for (const d of [...decisions].sort((a, b) => time(a.resolvedAt) - time(b.resolvedAt))) {
    if (d.resolution === "recomprar" || d.resolution === "trocar_fornecedor") latest.set(d.materialId, d);
  }
  return [...latest.values()]
    .filter((d) => !reordered.some((r) => r.materialId === d.materialId && time(r.finalizedAt) >= time(d.resolvedAt)))
    .map((d) => ({
      material_id: d.materialId,
      supplier_id: d.resolution === "recomprar" ? d.supplierId : null,
      quantity: pendingQuantity(d.kind, d.orderedQuantity, d.receivedQuantity),
      unit: d.unit,
    }));
}

export { dueDate };
