import { describe, expect, it } from "vitest";
import { daysLate, groupBySupplier, groupOrderForPrint, inOrder, isLate, orderProgress, receivingStats, supplierOrderText, type ReceivingItem, receivedDifference, withNewQuantity } from "./purchases";

const item = (over: Partial<ReceivingItem> = {}): ReceivingItem => ({
  id: "1",
  name: "AÇÚCAR",
  supplierId: "s1",
  supplierName: "BARRETOS",
  quantity: 10,
  unit: "kg",
  position: 0,
  expectedDate: null,
  purchaseDate: "2026-12-15",
  status: "aguardando",
  receivedQuantity: null,
  receivedAt: null,
  note: null,
  ...over,
});

describe("atraso", () => {
  it("sem previsão, vale o dia da compra: no dia não é atraso, no dia seguinte é", () => {
    expect(isLate(item(), "2026-12-15")).toBe(false);
    expect(isLate(item(), "2026-12-16")).toBe(true);
    expect(daysLate(item(), "2026-12-18")).toBe(3);
  });
  it("com previsão, vale a previsão", () => {
    const i = item({ expectedDate: "2026-12-20" });
    expect(isLate(i, "2026-12-20")).toBe(false);
    expect(isLate(i, "2026-12-21")).toBe(true);
  });
  it("recebido ou faltou nunca está atrasado", () => {
    expect(isLate(item({ status: "recebido" }), "2027-01-01")).toBe(false);
    expect(isLate(item({ status: "faltou" }), "2027-01-01")).toBe(false);
    expect(daysLate(item({ status: "recebido" }), "2027-01-01")).toBe(0);
  });
});

describe("indicadores do recebimento", () => {
  const items = [
    item({ id: "a" }),
    item({ id: "b", status: "recebido" }),
    item({ id: "c", supplierId: "s2", supplierName: "CBL", status: "faltou" }),
    item({ id: "d", supplierId: "s2", supplierName: "CBL", purchaseDate: "2026-12-17" }),
  ];
  it("conta por situação, atrasos e fornecedores pendentes", () => {
    const s = receivingStats(items, "2026-12-17");
    expect(s).toMatchObject({ total: 4, aguardando: 2, recebido: 1, faltou: 1, late: 1, dueToday: 1, suppliersPending: 2, suppliersLate: 1, suppliersTotal: 2, maxDaysLate: 2 });
    expect(s.receivedRatio).toBe(0.25);
    expect(s.resolvedRatio).toBe(0.5);
  });
  it("sem itens não divide por zero", () => {
    expect(receivingStats([], "2026-12-17").receivedRatio).toBeNull();
  });
});

describe("agrupamento por fornecedor", () => {
  it("ordena os fornecedores e mantém a ordem dos itens", () => {
    const g = groupBySupplier([
      item({ id: "1", supplierId: "b", supplierName: "Zeta" }),
      item({ id: "2", supplierId: "a", supplierName: "Alfa" }),
      item({ id: "3", supplierId: "b", supplierName: "Zeta" }),
    ]);
    expect(g.map((x) => x.supplierName)).toEqual(["Alfa", "Zeta"]);
    expect(g[1].items.map((i) => i.id)).toEqual(["1", "3"]);
  });
});

describe("rascunho do relatório de compras", () => {
  const d = (over = {}) => ({ hidden: false, flagged: false, supplierId: null, quantity: null, ordered: false, ...over });
  it("o que entra no pedido", () => {
    expect(inOrder(d())).toBe(false);
    expect(inOrder(d({ flagged: true }))).toBe(true);
    expect(inOrder(d({ supplierId: "s" }))).toBe(true);
    expect(inOrder(d({ flagged: true, hidden: true }))).toBe(false);
  });
  it("progresso: tudo relacionado libera o agrupamento", () => {
    const p = orderProgress([d({ flagged: true, supplierId: "s", ordered: true }), d({ flagged: true })]);
    expect(p).toMatchObject({ inOrder: 2, withSupplier: 1, ordered: 1, allRelated: false, readyToFinalize: 1 });
    const q = orderProgress([d({ supplierId: "s", ordered: true }), d({ supplierId: "t" })]);
    expect(q).toMatchObject({ allRelated: true, readyToFinalize: 1, relatedNotOrdered: 1 });
    expect(orderProgress([]).allRelated).toBe(false);
  });
});

describe("texto do pedido", () => {
  it("lista os itens com quantidade e medida", () => {
    expect(supplierOrderText("CBL", [{ name: "CREME DE LEITE", quantity: 4, unit: "cx" }, { name: "REQUEIJÃO", quantity: null, unit: null }])).toBe(
      "Pedido — CBL\n• CREME DE LEITE — 4 cx\n• REQUEIJÃO"
    );
  });
});

describe("groupOrderForPrint", () => {
  const names: Record<string, string> = { a: "Zeta", b: "Alfa" };
  const item = (name: string, supplierId: string | null, position: number) => ({ name, quantity: 1, unit: "kg", supplierId, position });
  it("separa por fornecedor em ordem alfabética, com os sem fornecedor por último", () => {
    const groups = groupOrderForPrint([item("X", null, 1), item("Y", "a", 2), item("W", "b", 3), item("V", "a", 1)], (id) => names[id]);
    expect(groups.map((g) => g.supplierName)).toEqual(["Alfa", "Zeta", "Sem fornecedor"]);
    expect(groups[1].items.map((i) => i.name)).toEqual(["V", "Y"]);
  });
  it("devolve vazio sem itens", () => {
    expect(groupOrderForPrint([], () => "")).toEqual([]);
  });
});

describe("quantidade do pedido alterada no recebimento", () => {
  const item = { quantity: 75, quantityChanged: false, originalQuantity: null, status: "recebido" as const, receivedQuantity: null };

  it("guarda o pedido original só na primeira alteração", () => {
    const once = withNewQuantity(item, 50);
    expect(once).toMatchObject({ quantity: 50, quantityChanged: true, originalQuantity: 75 });
    expect(withNewQuantity(once, 60)).toMatchObject({ quantity: 60, quantityChanged: true, originalQuantity: 75 });
  });

  it("voltar ao pedido original desfaz a marca", () => {
    expect(withNewQuantity(withNewQuantity(item, 50), 75)).toMatchObject({ quantity: 75, quantityChanged: false, originalQuantity: null });
  });

  it("marca o recebido que veio diferente do pedido original", () => {
    expect(receivedDifference(withNewQuantity(item, 50))).toEqual({ received: 50, original: 75 });
    expect(receivedDifference({ ...item, receivedQuantity: 60 })).toEqual({ received: 60, original: 75 });
    expect(receivedDifference({ ...withNewQuantity(item, 50), receivedQuantity: 75 })).toBeNull();
    expect(receivedDifference(item)).toBeNull();
    expect(receivedDifference({ ...withNewQuantity(item, 50), status: "aguardando" })).toBeNull();
  });
});
