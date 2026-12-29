import { dateToFortalezaISO } from "@/lib/dates";
import type { PurchaseStatus } from "@/lib/types/database.types";

export const STATUS_LABEL: Record<PurchaseStatus, string> = {
  aguardando: "Aguardando",
  recebido: "Recebido",
  faltou: "Faltou",
};

/** Item de uma compra finalizada, como o Recebimento em tempo real o usa. */
export type ReceivingItem = {
  /** comprado antes do "Novo pedido de compras" atual: dá para cancelar ou refazer pelo Recebimento */
  previousCycle?: boolean;
  id: string;
  name: string;
  supplierId: string | null;
  supplierName: string;
  quantity: number | null;
  unit: string | null;
  position: number;
  /** data prevista da entrega (vazia: vale o dia da compra) */
  expectedDate: string | null;
  /** dia em que a compra foi finalizada (AAAA-MM-DD) */
  purchaseDate: string;
  status: PurchaseStatus;
  receivedQuantity: number | null;
  receivedAt: string | null;
  note: string | null;
  /** faz parte do pedido atual (comprado desde o último "Novo pedido"): é dele a porcentagem do Recebimento */
  currentOrder?: boolean;
  /** a quantidade do pedido foi alterada depois de finalizado */
  quantityChanged?: boolean;
  /** o que tinha sido pedido antes da alteração */
  originalQuantity?: number | null;
};

type QuantityFields = Pick<ReceivingItem, "quantity" | "quantityChanged" | "originalQuantity">;

/** Como o item fica com a nova quantidade: guarda o pedido original, e voltar a ele desfaz a marca (igual ao banco). */
export function withNewQuantity<T extends QuantityFields>(item: T, quantity: number | null): T {
  if (quantity === item.quantity) return item;
  if (!item.quantityChanged) return { ...item, quantity, quantityChanged: true, originalQuantity: item.quantity };
  if (quantity === (item.originalQuantity ?? null)) return { ...item, quantity, quantityChanged: false, originalQuantity: null };
  return { ...item, quantity };
}

/** Recebido com quantidade diferente do pedido original: o que veio e o que tinha sido pedido (null quando bate). */
export function receivedDifference(item: QuantityFields & Pick<ReceivingItem, "status" | "receivedQuantity">): { received: number; original: number } | null {
  if (item.status !== "recebido") return null;
  const received = item.receivedQuantity ?? item.quantity;
  // pedido que começou sem quantidade: a referência é a quantidade atual
  const original = (item.quantityChanged ? item.originalQuantity : null) ?? item.quantity;
  if (received === null || original === null || received === original) return null;
  return { received, original };
}

/** Dia em que o item deveria ter chegado: a previsão, ou o dia da compra quando não há previsão. */
export function dueDate(item: Pick<ReceivingItem, "expectedDate" | "purchaseDate">): string {
  return item.expectedDate ?? item.purchaseDate;
}

/** Em atraso: ainda aguardando e o dia previsto já passou (a previsão vale o dia inteiro). */
export function isLate(item: Pick<ReceivingItem, "status" | "expectedDate" | "purchaseDate">, today: string): boolean {
  return item.status === "aguardando" && dueDate(item) < today;
}

/** Dias de atraso (0 quando não está atrasado). */
export function daysLate(item: Pick<ReceivingItem, "status" | "expectedDate" | "purchaseDate">, today: string): number {
  if (!isLate(item, today)) return 0;
  const a = Date.parse(`${dueDate(item)}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  return Math.max(1, Math.round((b - a) / 86_400_000));
}

export type SupplierGroup<T> = { supplierId: string | null; supplierName: string; items: T[] };

/** Agrupa por fornecedor (ordem alfabética), mantendo a ordem dos itens dentro de cada um. */
export function groupBySupplier<T extends { supplierId: string | null; supplierName: string }>(items: T[]): SupplierGroup<T>[] {
  const groups = new Map<string, SupplierGroup<T>>();
  for (const item of items) {
    const key = item.supplierId ?? `nome:${item.supplierName}`;
    const g = groups.get(key) ?? { supplierId: item.supplierId, supplierName: item.supplierName, items: [] };
    g.items.push(item);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => a.supplierName.localeCompare(b.supplierName, "pt-BR"));
}

export type ReceivingStats = {
  total: number;
  aguardando: number;
  recebido: number;
  faltou: number;
  /** aguardando com a data prevista vencida */
  late: number;
  /** maior atraso, em dias */
  maxDaysLate: number;
  /** itens que chegam hoje e ainda não chegaram */
  dueToday: number;
  /** fornecedores que ainda têm algo aguardando */
  suppliersPending: number;
  /** fornecedores com ao menos um item em atraso */
  suppliersLate: number;
  suppliersTotal: number;
  /** recebidos / total, de 0 a 1 (null sem itens) */
  receivedRatio: number | null;
  /** (recebidos + faltas) / total: quanto do pedido já foi resolvido */
  resolvedRatio: number | null;
};

export function receivingStats(items: ReceivingItem[], today: string): ReceivingStats {
  let aguardando = 0;
  let recebido = 0;
  let faltou = 0;
  let late = 0;
  let maxDaysLate = 0;
  let dueToday = 0;
  const pendingSuppliers = new Set<string>();
  const lateSuppliers = new Set<string>();
  const allSuppliers = new Set<string>();
  for (const it of items) {
    const key = it.supplierId ?? `nome:${it.supplierName}`;
    allSuppliers.add(key);
    if (it.status === "recebido") recebido += 1;
    else if (it.status === "faltou") faltou += 1;
    else {
      aguardando += 1;
      pendingSuppliers.add(key);
      if (isLate(it, today)) {
        late += 1;
        lateSuppliers.add(key);
        maxDaysLate = Math.max(maxDaysLate, daysLate(it, today));
      } else if (dueDate(it) === today) dueToday += 1;
    }
  }
  const total = items.length;
  return {
    total,
    aguardando,
    recebido,
    faltou,
    late,
    maxDaysLate,
    dueToday,
    suppliersPending: pendingSuppliers.size,
    suppliersLate: lateSuppliers.size,
    suppliersTotal: allSuppliers.size,
    receivedRatio: total > 0 ? recebido / total : null,
    resolvedRatio: total > 0 ? (recebido + faltou) / total : null,
  };
}

/** Texto do pedido de um fornecedor, pronto para copiar e mandar. */
export function supplierOrderText(supplierName: string, items: { name: string; quantity: number | null; unit: string | null }[]): string {
  const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
  const lines = items.map((i) => `• ${i.name}${i.quantity !== null ? ` — ${fmt(i.quantity)}${i.unit ? ` ${i.unit}` : ""}` : ""}`);
  return [`Pedido — ${supplierName}`, ...lines].join("\n");
}

export type PrintOrderItem = { name: string; quantity: number | null; unit: string | null; supplierId: string | null; position: number };
export type PrintOrderGroup = { supplierId: string | null; supplierName: string; items: { name: string; quantity: number | null; unit: string | null }[] };

/** Pedido para imprimir: um bloco por fornecedor (em ordem alfabética), com os itens na ordem da lista; os sem fornecedor ficam por último. */
export function groupOrderForPrint(items: PrintOrderItem[], supplierName: (id: string) => string): PrintOrderGroup[] {
  const groups = new Map<string, { supplierId: string | null; supplierName: string; list: PrintOrderItem[] }>();
  for (const it of items) {
    const key = it.supplierId ?? "sem";
    const g = groups.get(key) ?? { supplierId: it.supplierId, supplierName: it.supplierId ? supplierName(it.supplierId) : "Sem fornecedor", list: [] };
    g.list.push(it);
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => (a.supplierId === null ? 1 : 0) - (b.supplierId === null ? 1 : 0) || a.supplierName.localeCompare(b.supplierName, "pt-BR"))
    .map((g) => ({
      supplierId: g.supplierId,
      supplierName: g.supplierName,
      items: [...g.list].sort((a, b) => a.position - b.position).map(({ name, quantity, unit }) => ({ name, quantity, unit })),
    }));
}

/** Item do rascunho do Relatório de compras, para decidir o que entra na compra. */
export type DraftState = {
  hidden: boolean;
  flagged: boolean;
  supplierId: string | null;
  quantity: number | null;
  ordered: boolean;
};

/** Faz parte do pedido: foi marcado, relacionado a um fornecedor ou já pedido (e não está oculto). */
export function inOrder(d: DraftState): boolean {
  return !d.hidden && (d.flagged || d.supplierId !== null || d.ordered);
}

export type OrderProgress = {
  inOrder: number;
  withSupplier: number;
  ordered: number;
  /** todos os itens do pedido já têm fornecedor: dá para agrupar por fornecedor */
  allRelated: boolean;
  /** itens pedidos prontos para finalizar (pedido feito e com fornecedor) */
  readyToFinalize: number;
  /** com fornecedor mas sem o pedido feito (ficam para a próxima) */
  relatedNotOrdered: number;
};

export function orderProgress(drafts: DraftState[]): OrderProgress {
  const list = drafts.filter(inOrder);
  const withSupplier = list.filter((d) => d.supplierId !== null).length;
  const ordered = list.filter((d) => d.ordered).length;
  const ready = list.filter((d) => d.ordered && d.supplierId !== null).length;
  return {
    inOrder: list.length,
    withSupplier,
    ordered,
    allRelated: list.length > 0 && withSupplier === list.length,
    readyToFinalize: ready,
    relatedNotOrdered: list.filter((d) => d.supplierId !== null && !d.ordered).length,
  };
}

/**
 * O Recebimento deve perguntar o que fazer? Item de um pedido anterior que não chegou: marcado como faltou ou com o
 * prazo (inclusive o novo, de quem escolheu continuar aguardando) já vencido.
 */
export function needsDecision(item: ReceivingItem, today: string): boolean {
  if (!item.previousCycle || item.status === "recebido") return false;
  return item.status === "faltou" || isLate(item, today);
}

/** Devolutivas que encerram o item: o pedido foi cancelado ou vai ser refeito. */
const CLOSING_RESOLUTIONS: string[] = ["recomprar", "trocar_fornecedor", "cancelar"];

/**
 * O item aparece no Recebimento em tempo real? Sai o que foi cancelado ou refeito. De pedidos anteriores ficam só os que
 * ainda não chegaram (ou chegaram hoje); no pedido atual, ou olhando as compras de um dia, fica tudo.
 */
export function staysInReceiving(
  item: { status: string; receivedAt: string | null },
  { today, fullList, resolution }: { today: string; fullList: boolean; resolution?: string | null }
): boolean {
  if (item.status !== "recebido" && resolution && CLOSING_RESOLUTIONS.includes(resolution)) return false;
  if (fullList || item.status !== "recebido") return true;
  return !!item.receivedAt && dateToFortalezaISO(new Date(item.receivedAt)) >= today;
}

/**
 * O aviso de atraso aparece de novo? Fechado, ele só volta no dia seguinte ou quando outro item entra em atraso.
 * \`stored\` é o que foi guardado no aparelho ao fechar.
 */
export function shouldAlertLate(stored: string | null, today: string, ids: string[]): boolean {
  if (ids.length === 0) return false;
  try {
    const seen = JSON.parse(stored ?? "null") as { day?: string; ids?: string[] } | null;
    if (!seen || seen.day !== today) return true;
    return ids.some((id) => !seen.ids?.includes(id));
  } catch {
    return true;
  }
}
