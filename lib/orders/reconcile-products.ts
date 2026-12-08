/**
 * Quais produtos a regeneração do dia precisa revisar: os que têm falta no plano novo e também os que já têm um
 * pedido aberto. Um produto sem nenhuma falta no plano novo (a loja informou estoque acima do mínimo) precisa ser
 * revisitado para o pedido antigo dele ser cancelado ou reduzido; antes ele era pulado e o pedido velho ficava.
 */
export function productsToReconcile(planProductIds: Iterable<string>, existingOrderProductIds: Iterable<string>): string[] {
  return [...new Set([...planProductIds, ...existingOrderProductIds])];
}
