import { describe, expect, it } from "vitest";
import { scopeOrdersToBrand } from "./brand-scope";

describe("scopeOrdersToBrand", () => {
  const orders = [
    { id: "o1", quantity: 15 },
    { id: "o2", quantity: 4 },
  ];
  const contributions = [
    { order_id: "o1", store_id: "cafe-1", quantity: 10 },
    { order_id: "o1", store_id: "pao-1", quantity: 5 },
    { order_id: "o2", store_id: "pao-1", quantity: 4 },
  ];

  it("a marca vê só as lojas dela, com a quantidade dela", () => {
    const cafe = scopeOrdersToBrand(orders, contributions, new Set(["cafe-1"]));
    expect(cafe.orders).toEqual([{ id: "o1", quantity: 10 }]);
    expect(cafe.contributions).toHaveLength(1);

    const pao = scopeOrdersToBrand(orders, contributions, new Set(["pao-1"]));
    expect(pao.orders).toEqual([
      { id: "o1", quantity: 5 },
      { id: "o2", quantity: 4 },
    ]);
  });

  it("sem lojas na marca, nenhuma ordem", () => {
    expect(scopeOrdersToBrand(orders, contributions, new Set()).orders).toEqual([]);
  });
});
