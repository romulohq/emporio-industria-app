import { describe, expect, it } from "vitest";
import { cycleIsDue, incidentKind, lastPurchaseDay, pendingQuantity, resolutionsFor } from "./cycle";

describe("lastPurchaseDay", () => {
  it("devolve hoje quando hoje é o dia de compra", () => {
    expect(lastPurchaseDay("2026-12-21", "monday")).toBe("2026-12-21");
  });
  it("devolve a segunda mais recente nos outros dias", () => {
    expect(lastPurchaseDay("2026-12-19", "monday")).toBe("2026-12-14");
    expect(lastPurchaseDay("2026-12-23", "monday")).toBe("2026-12-21");
  });
});

describe("cycleIsDue", () => {
  it("fica desligado sem dia de compra", () => {
    expect(cycleIsDue(null, "2026-12-21", null)).toBe(false);
  });
  it("pede o início quando ainda não há ciclo ou o último é anterior ao dia de compra", () => {
    expect(cycleIsDue(null, "2026-12-21", "monday")).toBe(true);
    expect(cycleIsDue("2026-12-14", "2026-12-21", "monday")).toBe(true);
    expect(cycleIsDue("2026-12-14", "2026-12-23", "monday")).toBe(true);
  });
  it("não pede de novo depois de iniciado, nem antes do próximo dia de compra", () => {
    expect(cycleIsDue("2026-12-21", "2026-12-21", "monday")).toBe(false);
    expect(cycleIsDue("2026-12-21", "2026-12-27", "monday")).toBe(false);
    expect(cycleIsDue("2026-12-19", "2026-12-20", "monday")).toBe(false);
  });
});

describe("incidentKind", () => {
  const base = { expectedDate: "2026-12-17", purchaseDate: "2026-12-15", quantity: 10, receivedQuantity: null };
  it("aguardando só é incidência depois da previsão", () => {
    expect(incidentKind({ ...base, status: "aguardando" }, "2026-12-17")).toBeNull();
    expect(incidentKind({ ...base, status: "aguardando" }, "2026-12-18")).toBe("nao_entregue");
  });
  it("faltou sempre é incidência", () => {
    expect(incidentKind({ ...base, status: "faltou" }, "2026-12-10")).toBe("faltou");
  });
  it("recebido só é incidência quando chegou menos do que o pedido", () => {
    expect(incidentKind({ ...base, status: "recebido", receivedQuantity: 6 }, "2026-12-20")).toBe("chegou_menos");
    expect(incidentKind({ ...base, status: "recebido", receivedQuantity: 10 }, "2026-12-20")).toBeNull();
    expect(incidentKind({ ...base, status: "recebido", receivedQuantity: null }, "2026-12-20")).toBeNull();
  });
});

describe("pendingQuantity / resolutionsFor", () => {
  it("compra só a diferença quando chegou a menos", () => {
    expect(pendingQuantity("chegou_menos", 10, 6.5)).toBe(3.5);
    expect(pendingQuantity("faltou", 10, null)).toBe(10);
    expect(pendingQuantity("faltou", null, null)).toBeNull();
  });
  it("cada tipo tem as suas devolutivas", () => {
    expect(resolutionsFor("nao_entregue")).toContain("ja_chegou");
    expect(resolutionsFor("faltou")).not.toContain("ja_chegou");
    expect(resolutionsFor("chegou_menos")).not.toContain("ainda_chega");
  });
});
