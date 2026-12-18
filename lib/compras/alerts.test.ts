import { describe, expect, it } from "vitest";
import { shouldAlertLate, zeroedMaterials } from "./alerts";

const mats = [
  { id: "a", name: "AÇÚCAR", unit: "kg", position: 2 },
  { id: "b", name: "SAL", unit: "kg", position: 1 },
  { id: "c", name: "FARINHA", unit: "kg", position: 3 },
];

describe("matérias-primas zeradas", () => {
  it("vale a contagem mais recente de cada item", () => {
    const counts = [
      { material_id: "a", quantity: 0, count_date: "2026-12-10" },
      { material_id: "a", quantity: 5, count_date: "2026-12-12" },
      { material_id: "b", quantity: 3, count_date: "2026-12-10" },
      { material_id: "b", quantity: 0, count_date: "2026-12-15" },
    ];
    expect(zeroedMaterials(mats, counts).map((m) => m.id)).toEqual(["b"]);
  });

  it("item nunca contado não é considerado zerado", () => {
    expect(zeroedMaterials(mats, [])).toEqual([]);
  });

  it("ordena pela ordem da lista", () => {
    const counts = mats.map((m) => ({ material_id: m.id, quantity: 0, count_date: "2026-12-15" }));
    expect(zeroedMaterials(mats, counts).map((m) => m.id)).toEqual(["b", "a", "c"]);
  });
});

describe("alerta de entrega atrasada no painel", () => {
  const item = { status: "aguardando" as const, expectedDate: "2026-12-16", purchaseDate: "2026-12-14" }; // segunda 14, previsto quarta 16
  it("quarta ainda não alerta; quinta (48h depois do dia da compra) alerta", () => {
    expect(shouldAlertLate(item, "2026-12-16")).toBe(false);
    expect(shouldAlertLate(item, "2026-12-17")).toBe(true);
  });
  it("prazo curto: só alerta depois de 2 dias inteiros da compra", () => {
    const quick = { status: "aguardando" as const, expectedDate: "2026-12-14", purchaseDate: "2026-12-14" };
    expect(shouldAlertLate(quick, "2026-12-15")).toBe(false);
    expect(shouldAlertLate(quick, "2026-12-17")).toBe(true);
  });
  it("prazo longo: espera passar da previsão", () => {
    const slow = { status: "aguardando" as const, expectedDate: "2026-12-24", purchaseDate: "2026-12-14" };
    expect(shouldAlertLate(slow, "2026-12-20")).toBe(false);
    expect(shouldAlertLate(slow, "2026-12-25")).toBe(true);
  });
  it("já recebido não alerta", () => {
    expect(shouldAlertLate({ ...item, status: "recebido" }, "2026-12-30")).toBe(false);
  });
});
