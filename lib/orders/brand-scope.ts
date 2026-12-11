/**
 * Pedidos Osório por marca: a ordem de um produto pode juntar lojas das duas marcas. Na aba de uma marca ficam só as
 * contribuições das lojas dela; a ordem aparece com a quantidade dessa marca e some quando nenhuma loja da marca pede o produto.
 */
export function scopeOrdersToBrand<
  O extends { id: string; quantity: number },
  C extends { order_id: string; store_id: string; quantity: number },
>(orders: O[], contributions: C[], brandStoreIds: Set<string>): { orders: O[]; contributions: C[] } {
  const mine = contributions.filter((c) => brandStoreIds.has(c.store_id));
  const totalByOrder = new Map<string, number>();
  for (const c of mine) totalByOrder.set(c.order_id, (totalByOrder.get(c.order_id) ?? 0) + Number(c.quantity));
  return {
    contributions: mine,
    orders: orders.filter((o) => totalByOrder.has(o.id)).map((o) => ({ ...o, quantity: totalByOrder.get(o.id) ?? 0 })),
  };
}
