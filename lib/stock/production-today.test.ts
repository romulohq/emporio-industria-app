import { describe, expect, it } from "vitest";
import { scheduledToday, scheduleItemFor } from "./production-today";

const items = [
  "RECHEIO DE ESFIHA",
  "RECHEIO DE FRANGO",
  "PATÊ DE FRANGO",
  "SOBREPALETA SUÍNA",
  "SOBREPALETA SUÍNA EMP",
  "PÃO CARIOCA",
  "PÃO CARIOCA INTEGRAL",
  "FRICASSÊ",
].map((name) => ({ id: name, name }));

const match = (product: string) => scheduleItemFor(product, items)?.name ?? null;

describe("scheduleItemFor", () => {
  it("matches names written differently in the count and in the schedule", () => {
    expect(match("RECHEIO PARA ESFIRRA")).toBe("RECHEIO DE ESFIHA");
    expect(match("PATÊ DE FRANGO(24 UND)")).toBe("PATÊ DE FRANGO");
    expect(match("PALETA SUÍNA")).toBe("SOBREPALETA SUÍNA");
    expect(match("PALETA SUÍNA EMPANADA")).toBe("SOBREPALETA SUÍNA EMP");
    expect(match("PÃO CARIOCA (pct 150 und/) *Estoque max")).toBe("PÃO CARIOCA");
    expect(match("PÃO INTEGRAL")).toBe("PÃO CARIOCA INTEGRAL");
    expect(match("FRICASSÊ DE FRANGO")).toBe("FRICASSÊ");
  });

  it("returns null when nothing is clearly the same product", () => {
    expect(match("MOLHO MADEIRA")).toBeNull();
  });
});

describe("scheduledToday", () => {
  const products = [
    { id: "pate", name: "PATÊ DE FRANGO(24 UND)" },
    { id: "esfirra", name: "RECHEIO PARA ESFIRRA" },
  ];

  it("returns the action of the products that are in today's schedule", () => {
    const result = scheduledToday(products, items, [{ item_id: "PATÊ DE FRANGO", label: "2x Produzir" }]);
    expect([...result]).toEqual([["pate", "2x Produzir"]]);
  });

  it("does not move a product to a lookalike item just because that one is scheduled", () => {
    const result = scheduledToday(products, items, [{ item_id: "RECHEIO DE FRANGO", label: "Produzir" }]);
    expect(result.size).toBe(0);
  });
});
