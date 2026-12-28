import { PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { Check, ChevronRight, Clock, Printer } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth/get-session";
import { loadUnitScope } from "@/lib/orders/unit-scope";
import { scopeOrdersToBrand } from "@/lib/orders/brand-scope";
import { orderUnitOf, type OrdersContext } from "@/lib/orders/units";
import { StatusBadge } from "@/components/orders/status-badge";
import { IncludeStoreButton } from "@/components/orders/include-store-button";
import { AddToSeparation } from "@/components/orders/add-to-separation";
import { PedidosTabs } from "@/components/orders/pedidos-tabs";
import { updateOrderStatus } from "@/app/(app)/pedidos/actions";
import { loadDaySendHistory, type DaySendHistory } from "@/lib/orders/day-send-history";
import { weekdayOfISODate, formatBrDate, fortalezaDateISO, addDaysISO } from "@/lib/dates";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { STATUS_LABELS, STATUS_ORDER, WEEKDAY_LABELS, formatDateTime, formatQuantity } from "@/lib/format/labels";
import type { Product, ProductionOrder, ProductionOrderContribution, Sector, Store } from "@/lib/types/database.types";

export async function HistoryView({ ctx }: { ctx: OrdersContext }) {
  const { profile } = await requireUser();
  const supabase = await createClient();

  const todayISO = fortalezaDateISO();
  // only the orders of this screen's unit (the 500-order cap must not be spent on the other unit)
  // Osório: as lojas e os envios das lojas só são legíveis por administradores (RLS); a tela já é liberada por menu,
  // então quem tem acesso a Pedidos Osório lê esses dados pelo servidor (o Rui segue com o acesso de quem está logado)
  const reader = ctx.bySector ? supabase : createAdminClient();
  const scope = await loadUnitScope(reader, ctx);

  const [{ data: orders }, { data: sectors }, { data: products }] = await Promise.all([
    supabase
      .from("production_orders")
      .select("*")
      .eq("source", "auto_route")
      .in("sector_id", [...scope.sectorIds])
      .in("status", ["pending", "in_progress", "completed"])
      // Osório: a entrega de hoje ainda aparece em "Pedidos a separar"; o histórico começa no dia seguinte
      [ctx.key === "osorio" ? "lt" : "lte"]("delivery_date", todayISO)
      .order("delivery_date", { ascending: false })
      .limit(500),
    supabase.from("sectors").select("*"),
    supabase.from("products").select("*"),
  ]);

  const allOrdersList = (orders ?? []) as ProductionOrder[];
  const orderIds = allOrdersList.map((o) => o.id);
  // Osório: em lotes — com centenas de ordens numa consulta só ela falhava, e o dia aparecia como "Nenhum pedido gerado"
  let allContributions: ProductionOrderContribution[] = [];
  if (!ctx.bySector) {
    const chunks = Array.from({ length: Math.ceil(orderIds.length / 100) }, (_, i) => orderIds.slice(i * 100, i * 100 + 100));
    const pages = await Promise.all(
      chunks.map((ids) =>
        fetchAll<ProductionOrderContribution>((from, to) =>
          supabase.from("production_order_contributions").select("*").in("order_id", ids).order("order_id").order("store_id").range(from, to)
        )
      )
    );
    allContributions = pages.flat();
  } else if (orderIds.length) {
    const { data } = await supabase.from("production_order_contributions").select("*").in("order_id", orderIds);
    allContributions = (data ?? []) as ProductionOrderContribution[];
  }
  // Osório por marca: só as lojas da marca da aba (no Rui e na visão geral nada muda)
  const { orders: ordersList, contributions } = ctx.brand
    ? scopeOrdersToBrand(allOrdersList, allContributions, scope.storeIds)
    : { orders: allOrdersList, contributions: allContributions };

  const storeIds = [...new Set((contributions ?? []).map((c) => c.store_id))];
  const { data: stores } = storeIds.length
    ? await reader.from("stores").select("*").in("id", storeIds)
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

  // Osório: uma entrega em que as lojas enviaram mas nenhum pedido chegou a ser gerado (ex.: o envio veio depois do prazo e
  // ninguém o aceitou) também entra no histórico, para dar para ver quem enviou e quem não enviou
  if (!ctx.bySector && scope.storeIds.size > 0) {
    const sentDates = await fetchAll<{ delivery_date: string | null }>((from, to) =>
      reader
        .from("store_stock_reports")
        .select("delivery_date")
        .in("store_id", [...scope.storeIds])
        .not("delivery_date", "is", null)
        .lt("delivery_date", todayISO)
        .gte("delivery_date", addDaysISO(todayISO, -60))
        .order("delivery_date", { ascending: false })
        .order("id")
        .range(from, to)
    );
    // com o limite de ordens atingido, as datas mais antigas não foram lidas: não dá para dizer que ficaram sem pedido
    const oldestRead = allOrdersList.length === 500 ? allOrdersList[allOrdersList.length - 1].delivery_date : null;
    for (const row of sentDates) {
      const date = row.delivery_date;
      if (date && !tree.has(date) && (!oldestRead || date > oldestRead)) tree.set(date, new Map());
    }
  }

  const dateEntries = [...tree.entries()].sort(([a], [b]) => (a < b ? 1 : -1));

  // lojas que entraram em alguma ordem de cada entrega
  const contributedByDate = (() => {
    const byDate = new Map<string, Set<string>>();
    const dateByOrder = new Map(ordersList.map((o) => [o.id, o.delivery_date]));
    for (const c of contributions ?? []) {
      const date = dateByOrder.get(c.order_id);
      if (!date) continue;
      byDate.set(date, (byDate.get(date) ?? new Set<string>()).add(c.store_id));
    }
    return byDate;
  })();

  // Osório: quem enviou e quem não enviou cada entrega (o Rui Barbosa segue com a lista de sempre)
  const sendHistory: Map<string, DaySendHistory> = ctx.bySector
    ? new Map()
    : await loadDaySendHistory(
        reader,
        dateEntries.map(([date]) => date),
        scope.storeIds,
        Object.fromEntries(
          ((await reader.from("stores").select("id, name").in("id", [...scope.storeIds])).data ?? []).map((st) => [st.id as string, st.name as string])
        ),
        contributedByDate
      );

  // Osório: para colocar o envio de qualquer loja numa ordem de separação (hoje ou programada)
  let addStores: { id: string; name: string; hasRoute: boolean }[] = [];
  let openDates: string[] = [];
  if (!ctx.bySector) {
    const [{ data: scopeStores }, { data: routeDays }, { data: openOrders }] = await Promise.all([
      reader.from("stores").select("id, name").in("id", [...scope.storeIds]).eq("active", true).order("name"),
      reader.from("store_delivery_days").select("store_id").in("store_id", [...scope.storeIds]),
      reader
        .from("production_orders")
        .select("delivery_date")
        .eq("source", "auto_route")
        .in("sector_id", [...scope.sectorIds])
        .in("status", ["pending", "in_progress"])
        .gte("delivery_date", todayISO)
        .order("delivery_date")
        .limit(1000),
    ]);
    const withRoute = new Set((routeDays ?? []).map((d) => d.store_id as string));
    addStores = (scopeStores ?? []).map((st) => ({ id: st.id as string, name: st.name as string, hasRoute: withRoute.has(st.id as string) }));
    openDates = [...new Set((openOrders ?? []).map((o) => o.delivery_date as string))];
  }

  // a lista de produtos de um dia (detalhes de cada pedido)
  const productLists = (bySector: Map<string, ProductionOrder[]>) =>
    [...bySector.entries()].map(([sectorId, sectorOrders]) => (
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
    ));

  return (
    <div className="space-y-6">
      <PageHeader tone={ctx.brand ?? undefined} title="Pedidos — histórico" subtitle="Dias cuja entrega já chegou ou passou. Os últimos 500 pedidos automáticos." />

      <PedidosTabs basePath={ctx.basePath} dayLabel={ctx.bySector ? undefined : "Pedidos a separar"} />

      {!ctx.bySector && (
        <AddToSeparation stores={addStores} openDates={openDates} today={todayISO} brand={ctx.brand} dayPath={`${ctx.basePath}/dia`} />
      )}

      {dateEntries.length === 0 && (
        <p className="text-sm text-neutral-500">Nenhum pedido no histórico ainda.</p>
      )}

      {ctx.bySector ? (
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
                      href={`${ctx.basePath}/dia/imprimir?date=${deliveryDate}`}
                      className="flex items-center gap-1 text-xs font-medium text-orange-700 hover:text-orange-800"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Reimprimir
                    </Link>
                    <span className="text-xs font-medium text-orange-600 group-open:hidden">Ver detalhes</span>
                    <span className="hidden text-xs font-medium text-orange-600 group-open:inline">Ocultar detalhes</span>
                  </span>
                </summary>

                <div className="grid gap-4 border-t border-neutral-100 p-4 lg:grid-cols-2">{productLists(bySector)}</div>
              </details>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {dateEntries.map(([deliveryDate, bySector]) => {
            const orderCount = [...bySector.values()].reduce((sum, list) => sum + list.length, 0);
            const day = sendHistory.get(deliveryDate);
            const weekday = WEEKDAY_LABELS[weekdayOfISODate(deliveryDate)];
            const [, month, dayNumber] = deliveryDate.split("-");
            const monthShort = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(month) - 1];
            return (
              <details key={deliveryDate} className="group overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm transition-shadow open:shadow-md">
                <summary className="flex cursor-pointer list-none items-center gap-4 px-4 py-3.5 hover:bg-neutral-50/70 [&::-webkit-details-marker]:hidden">
                  <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-neutral-100 leading-none text-neutral-700 group-open:bg-neutral-800 group-open:text-white">
                    <span className="text-xl font-bold">{dayNumber}</span>
                    <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider opacity-70">{monthShort}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-neutral-900">Entrega de {weekday}, {formatBrDate(deliveryDate)}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                      {day && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 font-medium text-green-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                          {day.sent.length} {day.sent.length === 1 ? "enviou" : "enviaram"}
                        </span>
                      )}
                      {day && day.missing.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 font-medium text-orange-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                          {day.missing.length} sem enviar
                        </span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 font-medium ${orderCount === 0 ? "bg-red-50 text-red-700" : "bg-neutral-100 text-neutral-600"}`}>
                        {orderCount === 0 ? "Nenhum pedido gerado" : `${orderCount} ${orderCount === 1 ? "produto" : "produtos"}`}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    {orderCount > 0 && (
                      <Link
                        href={`${ctx.basePath}/dia/imprimir-romaneio?date=${deliveryDate}`}
                        className="hidden items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 sm:flex"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Reimprimir romaneio
                      </Link>
                    )}
                    <ChevronRight className="h-5 w-5 text-neutral-400 transition-transform group-open:rotate-90" />
                  </span>
                </summary>

                <div className="space-y-4 border-t border-neutral-100 bg-neutral-50/50 p-4">
                  <div className="grid gap-4 lg:grid-cols-2">
                    <section>
                      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-neutral-900">
                        <Check className="h-4 w-4 text-green-600" />
                        Lojas que enviaram
                        <span className="text-xs font-normal text-neutral-500">({day?.sent.length ?? 0})</span>
                      </h3>
                      {day && day.sent.length > 0 ? (
                        <ul className="grid gap-2">
                          {day.sent.map((store) => (
                            <li
                              key={store.storeId}
                              className={`rounded-lg border px-3 py-2 ${store.state === "on_time" ? "border-neutral-200 bg-white" : "border-violet-200 bg-violet-50"}`}
                            >
                              <div className="flex items-center gap-2">
                                <span className={`h-2 w-2 shrink-0 rounded-full ${store.state === "on_time" ? "bg-green-500" : "bg-violet-500"}`} />
                                <span className="truncate text-sm font-semibold text-neutral-900">{store.storeName}</span>
                              </div>
                              <p className="mt-0.5 pl-4 text-xs leading-snug text-neutral-600">
                                {store.state === "on_time"
                                  ? `Enviado em ${formatDateTime(store.sentAt)}`
                                  : store.state === "late_accepted"
                                    ? `Enviado depois do prazo, aceito · ${formatDateTime(store.sentAt)}`
                                    : `Enviado atrasado, aguardando aprovação · ${formatDateTime(store.sentAt)}`}
                              </p>
                              {!contributedByDate.get(deliveryDate)?.has(store.storeId) && (
                                <IncludeStoreButton
                                  storeId={store.storeId}
                                  storeName={store.storeName}
                                  deliveryDate={deliveryDate}
                                  deliveryLabel={`${weekday}, ${formatBrDate(deliveryDate)}`}
                                  brand={ctx.brand}
                                />
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="rounded-lg border border-dashed border-neutral-200 px-3 py-3 text-sm text-neutral-500">Nenhuma loja enviou para esta entrega.</p>
                      )}
                    </section>

                    <section>
                      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-neutral-900">
                        <Clock className="h-4 w-4 text-orange-500" />
                        Lojas que não enviaram
                        <span className="text-xs font-normal text-neutral-500">({day?.missing.length ?? 0})</span>
                      </h3>
                      {day && day.missing.length > 0 ? (
                        <ul className="grid gap-2">
                          {day.missing.map((store) => (
                            <li key={store.storeId} className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2">
                              <div className="flex items-center gap-2">
                                <span className="h-2 w-2 shrink-0 rounded-full bg-orange-400" />
                                <span className="truncate text-sm font-semibold text-neutral-900">{store.storeName}</span>
                              </div>
                              <p className="mt-0.5 pl-4 text-xs leading-snug text-neutral-600">
                                {store.usingOrderFrom
                                  ? `Não enviou pedido novo — a separação usou o último pedido dele, enviado em ${formatDateTime(store.usingOrderFrom)}`
                                  : "Não enviou pedido novo e nunca enviou um pedido antes — ficou fora do pedido"}
                              </p>
                              {store.usingOrderFrom && !contributedByDate.get(deliveryDate)?.has(store.storeId) && (
                                <IncludeStoreButton
                                  storeId={store.storeId}
                                  storeName={store.storeName}
                                  deliveryDate={deliveryDate}
                                  deliveryLabel={`${weekday}, ${formatBrDate(deliveryDate)}`}
                                  brand={ctx.brand}
                                  label="Incluir o último pedido"
                                />
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="rounded-lg border border-dashed border-green-200 bg-green-50/60 px-3 py-3 text-sm text-green-700">Todas as lojas enviaram.</p>
                      )}
                    </section>
                  </div>

                  {orderCount === 0 && (
                    <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
                      Nenhum pedido foi gerado para esta entrega. Quando uma loja envia depois do prazo e o envio não é aceito antes do dia da entrega, ele fica de fora do pedido.
                    </p>
                  )}

                  {orderCount > 0 && (
                  <details className="group/details rounded-xl border border-neutral-200 bg-white">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-sm font-medium text-neutral-800 [&::-webkit-details-marker]:hidden">
                      <span>Detalhes do pedido — {orderCount} {orderCount === 1 ? "produto" : "produtos"}</span>
                      <span className="text-xs font-medium text-orange-600 group-open/details:hidden">Ver detalhes</span>
                      <span className="hidden text-xs font-medium text-orange-600 group-open/details:inline">Ocultar detalhes</span>
                    </summary>
                    <div className="space-y-4 border-t border-neutral-100 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-neutral-500">Os produtos que entraram no pedido desta entrega, com a quantidade de cada loja.</p>
                        <Link
                          href={`${ctx.basePath}/dia/imprimir-romaneio?date=${deliveryDate}`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-orange-700"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Imprimir este pedido
                        </Link>
                      </div>
                      {productLists(bySector)}
                    </div>
                  </details>
                  )}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
