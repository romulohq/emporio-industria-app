import { describe, expect, it } from "vitest";
import { displayName, groupMaterials, parseQuantity } from "@/lib/compras/stock-materials";

describe("parseQuantity", () => {
  it("aceita vírgula e ponto", () => {
    expect(parseQuantity("1,5")).toBe(1.5);
    expect(parseQuantity(" 12.25 ")).toBe(12.25);
    expect(parseQuantity("0")).toBe(0);
  });
  it("vazio, negativo ou texto não valem", () => {
    expect(parseQuantity("")).toBeNull();
    expect(parseQuantity("  ")).toBeNull();
    expect(parseQuantity("-1")).toBeNull();
    expect(parseQuantity("abc")).toBeNull();
  });
});

describe("displayName", () => {
  it("tira o prefixo MP só do começo", () => {
    expect(displayName("MP AÇÚCAR CRISTAL")).toBe("AÇÚCAR CRISTAL");
    expect(displayName("CARNE MOIDA")).toBe("CARNE MOIDA");
    expect(displayName("COPO MP")).toBe("COPO MP");
  });
});

describe("groupMaterials", () => {
  it("agrupa mantendo a ordem de posição", () => {
    const rows = [
      { id: "c", groupName: "Câmaras", position: 3 },
      { id: "a", groupName: "Estoque seco", position: 1 },
      { id: "b", groupName: "Estoque seco", position: 2 },
    ];
    const groups = groupMaterials(rows);
    expect(groups.map((g) => g.groupName)).toEqual(["Estoque seco", "Câmaras"]);
    expect(groups[0].rows.map((r) => r.id)).toEqual(["a", "b"]);
  });
});
