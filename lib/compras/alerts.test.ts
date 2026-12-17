import { describe, expect, it } from "vitest";
import { zeroedMaterials } from "./alerts";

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
