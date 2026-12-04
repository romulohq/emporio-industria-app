import { describe, expect, it } from "vitest";
import { productSchema } from "@/lib/validations/product";

const base = {
  sector_id: "11111111-1111-4111-8111-111111111111",
  name: "BAGUETE",
  unit: "kg",
  min_quantity: "0",
  pack_quantity: "",
  production_group: "",
  factory_unit_id: "",
};

describe("preço de custo do produto", () => {
  it("fica vazio quando não é informado", () => {
    expect(productSchema.parse({ ...base, cost_price: "" }).cost_price).toBeNull();
    expect(productSchema.parse({ ...base, cost_price: null }).cost_price).toBeNull();
  });

  it("aceita vírgula ou ponto como separador decimal", () => {
    expect(productSchema.parse({ ...base, cost_price: "12,50" }).cost_price).toBe(12.5);
    expect(productSchema.parse({ ...base, cost_price: "3.075" }).cost_price).toBe(3.075);
  });

  it("recusa valor negativo ou que não é número", () => {
    expect(productSchema.safeParse({ ...base, cost_price: "-1" }).success).toBe(false);
    expect(productSchema.safeParse({ ...base, cost_price: "abc" }).success).toBe(false);
  });
});

describe("fábrica do produto", () => {
  it("vazia vira nulo (vale a fábrica do setor)", () => {
    expect(productSchema.parse({ ...base, cost_price: "", factory_unit_id: "" }).factory_unit_id).toBeNull();
  });

  it("aceita o id de uma fábrica e recusa texto solto", () => {
    const id = "22222222-2222-4222-8222-222222222222";
    expect(productSchema.parse({ ...base, cost_price: "", factory_unit_id: id }).factory_unit_id).toBe(id);
    expect(productSchema.safeParse({ ...base, cost_price: "", factory_unit_id: "osorio" }).success).toBe(false);
  });
});
