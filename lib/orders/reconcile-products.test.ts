import { describe, expect, it } from "vitest";
import { productsToReconcile } from "@/lib/orders/reconcile-products";

describe("productsToReconcile", () => {
  it("inclui o produto que tem pedido aberto mas já não tem nenhuma falta no plano novo", () => {
    // molho de tomate: a loja informou estoque acima do mínimo, então saiu do plano; o pedido antigo continua aberto
    expect(productsToReconcile(["pao"], ["pao", "molho"]).sort()).toEqual(["molho", "pao"]);
  });

  it("não repete produtos e aceita listas vazias", () => {
    expect(productsToReconcile(["a", "b"], ["b", "a"]).sort()).toEqual(["a", "b"]);
    expect(productsToReconcile([], [])).toEqual([]);
  });
});
