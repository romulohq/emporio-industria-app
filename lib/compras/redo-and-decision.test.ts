import { describe, expect, it } from "vitest";
import { pendingRedo, type RedoDecision } from "@/lib/compras/cycle";
import { needsDecision, type ReceivingItem } from "@/lib/compras/purchases";

const decision = (over: Partial<RedoDecision>): RedoDecision => ({
  materialId: "m1",
  supplierId: "s1",
  resolution: "recomprar",
  kind: "nao_entregue",
  orderedQuantity: 70,
  receivedQuantity: null,
  unit: "kg",
  resolvedAt: "2026-12-28T13:42:00+00:00",
  ...over,
});

describe("pendingRedo", () => {
  it("devolve o que ainda não foi comprado de novo", () => {
    expect(pendingRedo([decision({})], [])).toEqual([{ material_id: "m1", supplier_id: "s1", quantity: 70, unit: "kg" }]);
  });

  it("ignora o que já foi enviado ao Recebimento depois da decisão", () => {
    expect(pendingRedo([decision({})], [{ materialId: "m1", finalizedAt: "2026-12-28T17:44:00+00:00" }])).toEqual([]);
    expect(pendingRedo([decision({})], [{ materialId: "m1", finalizedAt: "2026-12-23T17:44:00+00:00" }])).toHaveLength(1);
  });

  it("um por item, com a decisão mais recente; outro fornecedor fica em aberto", () => {
    const rows = pendingRedo(
      [decision({ resolution: "trocar_fornecedor", resolvedAt: "2026-12-28T15:00:00+00:00" }), decision({ orderedQuantity: 10, resolvedAt: "2026-12-27T15:00:00+00:00" })],
      []
    );
    expect(rows).toEqual([{ material_id: "m1", supplier_id: null, quantity: 70, unit: "kg" }]);
  });
});

describe("needsDecision", () => {
  const item = (over: Partial<ReceivingItem>) =>
    ({ status: "aguardando", expectedDate: "2026-12-29", purchaseDate: "2026-12-23", previousCycle: true, ...over }) as ReceivingItem;

  it("pergunta quando a data do pedido anterior venceu ou o item faltou", () => {
    expect(needsDecision(item({}), "2026-12-29")).toBe(false);
    expect(needsDecision(item({}), "2026-12-30")).toBe(true);
    expect(needsDecision(item({ status: "faltou" }), "2026-12-28")).toBe(true);
  });

  it("não pergunta do pedido atual nem do que já chegou", () => {
    expect(needsDecision(item({ previousCycle: false }), "2027-01-10")).toBe(false);
    expect(needsDecision(item({ status: "recebido" }), "2027-01-10")).toBe(false);
  });
});
