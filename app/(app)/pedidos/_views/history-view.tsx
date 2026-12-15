import { PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { ChevronRight, Printer } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/get-session";
import { loadUnitScope } from "@/lib/orders/unit-scope";
import { scopeOrdersToBrand } from "@/lib/orders/brand-scope";
import { orderUnitOf, type OrdersContext } from "@/lib/orders/units";
import { StatusBadge } from "@/components/orders/status-badge";
import { PedidosTabs } from "@/components/orders/pedidos-tabs";
import { updateOrderStatus } from "@/app/(app)/pedidos/actions";
import { weekdayOfISODate, formatBrDate, fortalezaDateISO } from "@/lib/dates";
import { STATUS_LABELS, STATUS_ORDER, WEEKDAY_LABELS, formatQuantity } from "@/lib/format/labels";
import type { Product, ProductionOrder, ProductionOrderContribution, Sector, Store } from "@/lib/types/database.types";

export async function HistoryView({ ctx }: { ctx: OrdersContext }) {
  const { profile } = await requireUser();
  const supabase = await createClient();

  const todayISO = fortalezaDateISO();
  // only the orders of this screen's unit (the 500-order cap must not be spent on the other unit)
  const scope = await loadUnitScope(supabase, ctx);

  const [{ data: orders }, { data: sectors }, { data: products }] = await Promise.all([
    supabase
      .from("production_orders")
      .select("*")
      .eq("source", "auto_route")
      .in("sector_id", [...scope.sectorIds])
      .in("status", ["pending", "in_progress", "completed"])
      .lte("delivery_date", todayISO)
      .order("delivery_date", { ascending: false })
      .limit(500),
    supabase.from("sectors").select("*"),
    supabase.from("products").select("*"),
  ]);

  const allOrdersList = (orders ?? []) as ProductionOrder[];
  const orderIds = allOrdersList.map((o) => o.id);
  const { data: allContributions } = orderIds.length
    ? await supabase.from("production_order_contributions").select("*").in("order_id", orderIds)
    : { data: [] as ProductionOrderContribution[] };
  // Osório por marca: só as lojas da marca da aba (no Rui e na visão geral nada muda)
  const { orders: ordersList, contributions } = ctx.brand
    ? scopeOrdersToBrand(allOrdersList, (allContributions ?? []) as ProductionOrderContribution[], scope.storeIds)
    : { orders: allOrdersList, contributions: (allContributions ?? []) as ProductionOrderContribution[] };

  const storeIds = [...new Set((contributions ?? []).map((c) => c.store_id))];
  const { data: stores } = storeIds.length
    ? await supabase.from("stores").select("*").in("id", storeIds)
    : { data: [] as Store[] };

  const sectorsById = Object.fromEntries(((sectors ?? []) as Sector[]).map((s) => [s.id, s]));
  const productsById = Object.fromEntries(((products ?? []) as Product[]).map((p) => [p.id, p]));
  const storesById = Object.fromEntries(((stores ?? []) as Store[]).map((s) => [s.id, s]));

  const contributionsByOrder = new Map<string, ProductionOrderContribution[]>();
  for (const c of (contributions ?? []) as ProductionOrderContribution[]) {
    const list = contributionsByOrder.get(c.order_id) ?? [];
    list.push(c);
    contributionsByOrder.set(c.order_id, list);
  }

  // delivery_date -> sector -> orders
  const tree = new Map<string, Map<string, ProductionOrder[]>>();
  for (const order of ordersList) {
    if (!order.delivery_date) continue;
    const bySector = tree.get(order.delivery_date) ?? new Map<string, ProductionOrder[]>();
    // Osório orders are one list of products (no sector split)
    const groupKey = ctx.bySector ? order.sector_id : "all";
    const list = bySector.get(groupKey) ?? [];
    list.push(order);
    bySector.set(groupKey, list);
    tree.set(order.delivery_date, bySector);
  }

  const dateEntries = [...tree.entries()].sort(([a], [b]) => (a < b ? 1 : -1));

  return (
    <div className="space-y-6">
      <PageHeader tone={ctx.brand ?? undefined} title="Pedidos — histórico" subtitle="Dias cuja entrega já chegou ou passou. Os últimos 500 pedidos automáticos." />

      <PedidosTabs isAdmin={profile.is_admin} basePath={ctx.basePath} dayLabel={ctx.bySector ? undefined : "Pedidos a separar"} />

      {dateEntries.length === 0 && (
        <p className="text-sm text-neutral-500">Nenhum pedido no histórico ainda.</p>
      )}

      <div className="space-y-2">
        {dateEntries.map(([deliveryDate, bySector]) => {
          const orderCount = [...bySector.values()].reduce((sum, list) => sum + list.length, 0);
          return (
            <details key={deliveryDate} className="group rounded-lg border border-neutral-200 bg-white">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2">
                  <ChevronRight className="h-4 w-4 text-neutral-400 transition-transform group-open:rotate-90" />
                  <span className="font-semibold text-neutral-900">
                    Entrega — {WEEKDAY_LABELS[weekdayOfISODate(deliveryDate)]}, {formatBrDate(deliveryDate)}
                  </span>
                  <span className="text-xs text-neutral-500">
                    {orderCount} {orderCount === 1 ? "produto" : "produtos"}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <Link
                    href={`${ctx.basePath}/dia/${ctx.bySector ? "imprimir" : "imprimir-romaneio"}?date=${deliveryDate}`}
                    className="flex items-center gap-1 text-xs font-medium text-orange-700 hover:text-orange-800"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    {ctx.bySector ? "Reimprimir" : "Reimprimir romaneio"}
                  </Link>
                  <span className="text-xs font-medium text-orange-600 group-open:hidden">Ver detalhes</span>
                  <span className="hidden text-xs font-medium text-orange-600 group-open:inline">Ocultar detalhes</span>
                </span>
              </summary>

              <div className={ctx.bySector ? "grid gap-4 border-t border-neutral-100 p-4 lg:grid-cols-2" : "grid gap-4 border-t border-neutral-100 p-4"}>
                {[...bySector.entries()].map(([sectorId, sectorOrders]) => (
                  <div key={sectorId} className="rounded-lg border border-neutral-200 bg-white">
                    <div className="border-b border-neutral-100 px-4 py-3 font-semibold text-neutral-900">
                      {ctx.bySector ? sectorsById[sectorId]?.name : "Produtos do pedido"}
                    </div>
                    <div className="divide-y divide-neutral-100">
                      {(ctx.bySector ? sectorOrders : [...sectorOrders].sort((a, b) => (productsById[a.product_id]?.name ?? "").localeCompare(productsById[b.product_id]?.name ?? ""))).map((order) => {
                        const product = productsById[order.product_id];
                        const orderContributions = contributionsByOrder.get(order.id) ?? [];
                        return (
                          <div key={order.id} className="px-4 py-3">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-neutral-900">{product?.name ?? "—"}</span>
                              <span className="font-semibold text-neutral-900">
                                {product ? formatQuantity(order.quantity, orderUnitOf(product)) : order.quantity}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-neutral-500">
                              {orderContributions
                                .map((c) => `${storesById[c.store_id]?.name ?? "?"} (${c.quantity})`)
                                .join(", ")}
                            </p>
                            <div className="mt-1 flex items-center justify-end">
                              <StatusBadge status={order.status} />
                            </div>
                            {profile.is_admin && (
                              <form action={updateOrderStatus} className="mt-2 flex items-center gap-2">
                                <input type="hidden" name="order_id" value={order.id} />
                                <select
                                  name="status"
                                  defaultValue={order.status}
                                  className="rounded-md border border-neutral-300 px-2 py-1 text-xs"
                                >
                                  {STATUS_ORDER.map((status) => (
                                    <option key={status} value={status}>
                                      {STATUS_LABELS[status]}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="submit"
                                  className="rounded-md bg-orange-600 px-2 py-1 text-xs text-white hover:bg-orange-700"
                                >
                                  Aplicar
                                </button>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
