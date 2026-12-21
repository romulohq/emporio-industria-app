import { PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { ChevronRight, Printer, Truck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { classifyCycleReports } from "@/lib/orders/classify-send";
import { requireUser } from "@/lib/auth/get-session";
import { loadUnitScope } from "@/lib/orders/unit-scope";
import { scopeOrdersToBrand } from "@/lib/orders/brand-scope";
import { orderUnitOf, type OrdersContext } from "@/lib/orders/units";
import { PedidosTabs } from "@/components/orders/pedidos-tabs";
import { ContributionMenu, type ContributionHistoryItem } from "@/components/orders/contribution-menu";
import { LateStoreCard } from "@/components/orders/late-store-card";
import { LateReportsPopup } from "@/components/orders/late-reports-popup";
import { UpdateOrdersButton } from "@/components/orders/update-orders-button";
import { getUndecidedLateReports } from "@/lib/orders/late-reports";
import { groupLateReportsByStore } from "@/lib/orders/group-late-by-store";
import {
  deliveryDatesInProduction,
  productionDateForDelivery,
  sendDeadlineForDelivery,
} from "@/lib/delivery-schedule";
import { weekdayOfISODate, formatBrDate, fortalezaDateISO, dateToFortalezaISO } from "@/lib/dates";
import { WEEKDAY_LABELS, formatQuantity } from "@/lib/format/labels";
import type {
  Product,
  ProductionOrder,
  ProductionOrderContribution,
  Sector,
  Store,
  StoreDeliveryDay,
  StoreStockReport,
} from "@/lib/types/database.types";

type StoreSendState = "on_time" | "late" | "none";

type OsorioStoreRow = {
  storeId: string;
  name: string;
  group: "in_time" | "after_deadline" | "unsent";
  awaitingApproval: boolean;
  /** quando a loja enviou (no prazo/depois do prazo) ou, para quem não enviou, quando foi o último pedido usado */
  at: number | null;
  items: { name: string; quantity: string }[];
};

type CycleReport = {
  id: string;
  store_id: string;
  delivery_date: string | null;
  created_at: string;
  late_for_order_id: string | null;
  late_without_order: boolean;
  late_acknowledged: boolean;
};

const SEND_STATE_DOT: Record<StoreSendState, string> = {
  on_time: "bg-green-500",
  late: "bg-orange-400",
  none: "bg-neutral-300",
};

const SEND_STATE_LEGEND = [
  { state: "on_time", label: "Pedido enviado no prazo" },
  { state: "late", label: "Enviado atrasado, aguardando aprovação" },
  { state: "none", label: "Pedido ainda não enviado" },
] as const;

export async function DayView({ ctx }: { ctx: OrdersContext }) {
  await requireUser();
  const supabase = await createClient();
  // lojas, dias de entrega e envios só são legíveis por admin (RLS); a tela é liberada por menu e quem tem o menu vê o
  // mesmo que o admin. Produtos, setores e ordens seguem com o acesso de quem está logado.
  const reader = createAdminClient();

  const todayISO = fortalezaDateISO();

  const [{ data: rawOrders }, { data: sectors }, { data: products }] = await Promise.all([
    supabase
      .from("production_orders")
      .select("*")
      .eq("source", "auto_route")
      .in("status", ["pending", "in_progress"])
      // Osório: a entrega de hoje (segunda) está sendo separada agora; no Rui a entrega que chegou já vai para o histórico
      [ctx.key === "osorio" ? "gte" : "gt"]("delivery_date", todayISO)
      .order("delivery_date", { ascending: true }),
    supabase.from("sectors").select("*"),
    supabase.from("products").select("*"),
  ]);

  // only the orders of this screen's unit (its sectors) and, below, only its stores
  const scope = await loadUnitScope(reader, ctx);
  const allOrders = (rawOrders ?? []).filter((o) => scope.sectorIds.has(o.sector_id));

  const orderIds = allOrders.map((o) => o.id);
  const allContributions = orderIds.length
    ? await fetchAll<ProductionOrderContribution>((from, to) =>
        supabase
          .from("production_order_contributions")
          .select("*")
          .in("order_id", orderIds)
          .order("order_id")
          .order("store_id")
          .range(from, to)
      )
    : ([] as ProductionOrderContribution[]);

  // Osório por marca: só as lojas da marca da aba (no Rui e na visão geral nada muda)
  const { orders, contributions } = ctx.brand
    ? scopeOrdersToBrand(allOrders, allContributions, scope.storeIds)
    : { orders: allOrders, contributions: allContributions };

  // contributions built from an earlier cycle's report (store didn't send for this delivery)
  const contributionReportIds = [...new Set((contributions ?? []).map((c) => c.report_id).filter(Boolean))] as string[];
  const { data: contributionReports } = contributionReportIds.length
    ? await reader.from("store_stock_reports").select("id, delivery_date, created_at").in("id", contributionReportIds)
    : { data: [] as Pick<StoreStockReport, "id" | "delivery_date" | "created_at">[] };
  const reportById = new Map(
    ((contributionReports ?? []) as Pick<StoreStockReport, "id" | "delivery_date" | "created_at">[]).map((r) => [r.id, r])
  );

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

  // admins get a per-store report history so they can pick an older one manually
  const historyByStoreProduct = new Map<string, ContributionHistoryItem[]>();
  if (storeIds.length) {
    const productIds = [...new Set((orders ?? []).map((o) => o.product_id))];
    const { data: reports } = await supabase
      .from("store_stock_reports")
      .select("*")
      .in("store_id", storeIds)
      .in("product_id", productIds)
      .order("created_at", { ascending: false })
      .limit(1000);

    for (const report of (reports ?? []) as StoreStockReport[]) {
      const key = `${report.store_id}:${report.product_id}`;
      const list = historyByStoreProduct.get(key) ?? [];
      if (list.length < 15) {
        list.push({ reportId: report.id, createdAt: report.created_at, quantityReported: report.quantity_reported });
        historyByStoreProduct.set(key, list);
      }
    }
  }

  // admins get a grouped inbox of late reports for stragglers that missed an already-generated order
  const lateStores = groupLateReportsByStore(await getUndecidedLateReports(scope));
  const lateCount = lateStores.length;

  // delivery_date -> sector -> orders
  const tree = new Map<string, Map<string, ProductionOrder[]>>();
  for (const order of (orders ?? []) as ProductionOrder[]) {
    if (!order.delivery_date) continue;
    const bySector = tree.get(order.delivery_date) ?? new Map<string, ProductionOrder[]>();
    // Osório orders are one list of products (no sector split)
    const groupKey = ctx.bySector ? order.sector_id : "all";
    const list = bySector.get(groupKey) ?? [];
    list.push(order);
    bySector.set(groupKey, list);
    tree.set(order.delivery_date, bySector);
  }

  const dateEntries = [...tree.entries()].sort(([a], [b]) => (a < b ? -1 : 1));

  // deliveries whose production day has started should already have an order — check them for
  // missing stores even when nothing was generated yet, so a day with zero reports isn't
  // simply invisible just because there's no order to hang the warning on
  const inProductionDates = deliveryDatesInProduction(todayISO, ctx.key);
  const orderDates = dateEntries.map(([d]) => d);
  const checkDates = [...new Set([...orderDates, ...inProductionDates])];
  const weekdaysNeeded = [...new Set(checkDates.map((d) => weekdayOfISODate(d)))];

  // every row of every report (about 70 per send): read in pages, a single request stops at 1000 rows
  const [{ data: allDeliveryDays }, cycleReports] = await Promise.all([
    weekdaysNeeded.length
      ? reader.from("store_delivery_days").select("*").in("weekday", weekdaysNeeded)
      : Promise.resolve({ data: [] as StoreDeliveryDay[] }),
    checkDates.length
      ? fetchAll<CycleReport>((from, to) =>
          reader
            .from("store_stock_reports")
            .select("id, store_id, delivery_date, created_at, late_for_order_id, late_without_order, late_acknowledged")
            .in("delivery_date", checkDates)
            .order("created_at")
            .order("id")
            .range(from, to)
        )
      : Promise.resolve([] as CycleReport[]),
  ]);

  const scheduledStoreIdsByDate = new Map<string, Set<string>>();
  for (const date of checkDates) {
    const weekday = weekdayOfISODate(date);
    const ids = new Set(
      ((allDeliveryDays ?? []) as StoreDeliveryDay[])
        .filter((d) => d.weekday === weekday && scope.storeIds.has(d.store_id))
        .map((d) => d.store_id)
    );
    scheduledStoreIdsByDate.set(date, ids);
  }

  // what a late report's approval decision was, if any (admin client: decisions are admin/sector-gated)
  const lateReportIds = ((cycleReports ?? []) as CycleReport[])
    .filter((r) => (r.late_for_order_id !== null || r.late_without_order) && r.late_acknowledged)
    .map((r) => r.id);
  const lastDecisionByReport = new Map<string, string>();
  if (lateReportIds.length) {
    const { data: decisions } = await createAdminClient()
      .from("late_report_decisions")
      .select("report_id, decision, decided_at")
      .in("report_id", lateReportIds)
      .order("decided_at", { ascending: true });
    for (const d of (decisions ?? []) as { report_id: string; decision: string }[]) {
      lastDecisionByReport.set(d.report_id, d.decision);
    }
  }

  const reportsByKey = new Map<string, CycleReport[]>();
  for (const r of (cycleReports ?? []) as CycleReport[]) {
    if (!r.delivery_date || !scope.storeIds.has(r.store_id)) continue;
    const key = `${r.delivery_date}:${r.store_id}`;
    reportsByKey.set(key, [...(reportsByKey.get(key) ?? []), r]);
  }


  const allScheduledStoreIds = new Set<string>();
  for (const ids of scheduledStoreIdsByDate.values()) for (const id of ids) allScheduledStoreIds.add(id);
  const { data: allStoresForMissing } = allScheduledStoreIds.size
    ? await reader.from("stores").select("id, name").in("id", [...allScheduledStoreIds])
    : { data: [] as { id: string; name: string }[] };
  const storeNameById = Object.fromEntries((allStoresForMissing ?? []).map((s) => [s.id, s.name]));

  // which scheduled stores carry each ordered product — so stores asking for zero are listed too.
  // Only store/product pairs are read (never the minimum values), through the admin client
  // because store_product_mins is admin-only.
  const carriers = new Set<string>();
  const orderProductIds = [...new Set((orders ?? []).map((o) => o.product_id as string))];
  if (allScheduledStoreIds.size && orderProductIds.length) {
    const admin = createAdminClient();
    for (let from = 0; ; from += 1000) {
      const { data: page } = await admin
        .from("store_product_mins")
        .select("store_id, product_id")
        .in("store_id", [...allScheduledStoreIds])
        .in("product_id", orderProductIds)
        .order("store_id")
        .order("product_id")
        .range(from, from + 999);
      for (const row of page ?? []) carriers.add(`${row.store_id}:${row.product_id}`);
      if (!page || page.length < 1000) break;
    }
  }

  // green = sent on time, or sent late and approved (the order was updated with it);
  // orange = sent late and still waiting for an admin's approval; gray = anything else (not sent,
  // refused, or never sent). Listed green, orange, gray; green/orange oldest send first.
  const STATE_RANK: Record<StoreSendState, number> = { on_time: 0, late: 1, none: 2 };
  const consideredByDate = new Map<string, { name: string; state: StoreSendState }[]>();
  for (const date of checkDates) {
    const scheduled = scheduledStoreIdsByDate.get(date) ?? new Set<string>();
    const deadlineMs = sendDeadlineForDelivery(date).getTime();
    const list = [...scheduled]
      .map((id) => {
        const classified = classifyCycleReports(reportsByKey.get(`${date}:${id}`) ?? [], deadlineMs, lastDecisionByReport);
        const state: StoreSendState =
          classified?.state === "on_time" ? "on_time" : classified?.state === "late" ? "late" : "none";
        return { name: storeNameById[id] ?? "?", state, sentAt: state === "none" ? Infinity : classified!.sentAt };
      })
      .sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || a.sentAt - b.sentAt || a.name.localeCompare(b.name));
    consideredByDate.set(date, list);
  }

  // Osório: lista de lojas por envio (no prazo, depois do prazo, sem pedido novo), com data e hora
  const GROUP_ORDER = ["in_time", "after_deadline", "unsent"];
  const osorioStoresByDate = new Map<string, OsorioStoreRow[]>();
  if (!ctx.bySector) {
    const unsentNeedingDate = new Set<string>();
    for (const date of checkDates) {
      const scheduled = scheduledStoreIdsByDate.get(date) ?? new Set<string>();
      const deadlineMs = sendDeadlineForDelivery(date).getTime();
      const dateOrders = (orders ?? []).filter((o) => o.delivery_date === date);
      const list: OsorioStoreRow[] = [...scheduled].map((id) => {
        const classified = classifyCycleReports(reportsByKey.get(`${date}:${id}`) ?? [], deadlineMs, lastDecisionByReport);
        const sent = classified?.state === "on_time" || classified?.state === "late";
        const items: OsorioStoreRow["items"] = [];
        let usedAt: number | null = null;
        for (const order of dateOrders) {
          const c = (contributionsByOrder.get(order.id) ?? []).find((x) => x.store_id === id);
          if (!c) continue;
          const product = productsById[order.product_id];
          if (c.quantity > 0 && product) items.push({ name: product.name, quantity: formatQuantity(c.quantity, orderUnitOf(product)) });
          const report = c.report_id ? reportById.get(c.report_id) : undefined;
          if (report) usedAt = Math.max(usedAt ?? 0, new Date(report.created_at).getTime());
        }
        items.sort((a, b) => a.name.localeCompare(b.name));
        if (!sent && usedAt === null) unsentNeedingDate.add(id);
        return {
          storeId: id,
          name: storeNameById[id] ?? "?",
          group: !sent ? "unsent" : classified!.sentAt > deadlineMs ? "after_deadline" : "in_time",
          awaitingApproval: classified?.state === "late",
          at: sent ? classified!.sentAt : usedAt,
          items,
        };
      });
      list.sort(
        (a, b) =>
          GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) ||
          (a.at ?? Infinity) - (b.at ?? Infinity) ||
          a.name.localeCompare(b.name)
      );
      osorioStoresByDate.set(date, list);
    }
    // a loja sem pedido novo cujo pedido usado não aparece nas contribuições (tudo acima do mínimo): busca o último pedido dela
    if (unsentNeedingDate.size) {
      const lastByStore = new Map<string, number>();
      await Promise.all(
        [...unsentNeedingDate].map(async (storeId) => {
          const { data } = await supabase
            .from("store_stock_reports")
            .select("created_at")
            .eq("store_id", storeId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (data?.created_at) lastByStore.set(storeId, new Date(data.created_at as string).getTime());
        })
      );
      for (const list of osorioStoresByDate.values()) {
        for (const entry of list) if (entry.group === "unsent" && entry.at === null) entry.at = lastByStore.get(entry.storeId) ?? null;
      }
    }
  }

  // only give an in-production delivery its own section if there's actually something expected
  // for it (an order already, or at least one store scheduled) — otherwise there's nothing to
  // warn about and it would just be an empty section for a day with nothing due
  const extraDates = inProductionDates.filter(
    (d) => !orderDates.includes(d) && (scheduledStoreIdsByDate.get(d)?.size ?? 0) > 0
  );
  const renderDates = [...new Set([...orderDates, ...extraDates])].sort();

  return (
    <div className="space-y-6">
      <PageHeader
        tone={ctx.brand ?? undefined}
        title="Pedidos — por dia"
        subtitle={
          ctx.bySector
            ? "Gerado automaticamente a partir do estoque relatado pelas lojas da Unidade Rui Barbosa, considerando o dia de entrega cadastrado de cada loja."
            : "Gerado automaticamente a partir do estoque de congelados relatado pelas lojas, em pacotes, considerando o dia de entrega cadastrado de cada loja."
        }
        actions={<UpdateOrdersButton lateCount={lateCount} unit={ctx.key} brand={ctx.brand} />}
      />

      <PedidosTabs basePath={ctx.basePath} dayLabel={ctx.bySector ? undefined : "Pedidos a separar"} />

      {lateStores.length > 0 && (
        <>
          <LateReportsPopup stores={lateStores} separating={!ctx.bySector} />
          <div className="space-y-2">
            {lateStores.map((store) => (
              <LateStoreCard
                key={`${store.storeId}:${store.deliveryDate}`}
                storeId={store.storeId}
                storeName={store.storeName}
                deliveryDate={store.deliveryDate}
                deliveryLabel={`${WEEKDAY_LABELS[weekdayOfISODate(store.deliveryDate)]}, ${formatBrDate(store.deliveryDate)}`}
                sentAt={store.sentAt}
                separating={!ctx.bySector}
              />
            ))}
          </div>
        </>
      )}

      {renderDates.length === 0 && (
        <p className="text-sm text-neutral-500">{ctx.bySector ? "Nenhuma ordem automática em aberto no momento." : "Nenhum pedido a separar em aberto no momento."}</p>
      )}

      {renderDates.map((deliveryDate) => {
        const bySector = tree.get(deliveryDate);
        return (
        <div key={deliveryDate} className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-neutral-900">
                {ctx.bySector
                  ? `Ordem de produção — ${WEEKDAY_LABELS[weekdayOfISODate(productionDateForDelivery(deliveryDate, ctx.key))]}, ${formatBrDate(productionDateForDelivery(deliveryDate, ctx.key))}`
                  : `Pedidos para separação - ${WEEKDAY_LABELS[weekdayOfISODate(productionDateForDelivery(deliveryDate, ctx.key))].toLowerCase()} ${formatBrDate(productionDateForDelivery(deliveryDate, ctx.key))}`}
              </h2>
              <p className="text-sm text-neutral-500">
                Entrega: {WEEKDAY_LABELS[weekdayOfISODate(deliveryDate)]}, {formatBrDate(deliveryDate)}
              </p>
            </div>
            {bySector && (
              <div className="flex items-center gap-3">
                {ctx.bySector && (
                  <Link
                    href={`${ctx.basePath}/dia/imprimir?date=${deliveryDate}`}
                    className="flex items-center gap-1 text-sm font-medium text-orange-700 hover:text-orange-800"
                  >
                    <Printer className="h-4 w-4" />
                    Imprimir todas
                  </Link>
                )}
                <Link
                  href={`${ctx.basePath}/dia/imprimir-romaneio?date=${deliveryDate}`}
                  className="flex items-center gap-1 text-sm font-medium text-orange-700 hover:text-orange-800"
                >
                  <Truck className="h-4 w-4" />
                  Imprimir romaneio
                </Link>
              </div>
            )}
          </div>

          {!ctx.bySector && (osorioStoresByDate.get(deliveryDate)?.length ?? 0) > 0 && (
            <OsorioStoreList stores={osorioStoresByDate.get(deliveryDate)!} />
          )}

          {ctx.bySector && (consideredByDate.get(deliveryDate)?.length ?? 0) > 0 && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-400">
                <span className="font-medium text-neutral-500">Lojas consideradas nesta ordem</span>
                {SEND_STATE_LEGEND.map((item) => (
                  <span key={item.state} className="flex items-center gap-1">
                    <span className={`h-2 w-2 rounded-full ${SEND_STATE_DOT[item.state]}`} />
                    {item.label}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {consideredByDate.get(deliveryDate)!.map((store) => (
                  <span
                    key={store.name}
                    title={SEND_STATE_LEGEND.find((i) => i.state === store.state)?.label}
                    className="flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 py-1"
                  >
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${SEND_STATE_DOT[store.state]}`} />
                    {store.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {!bySector ? (
            <p className="text-sm text-neutral-500">Nenhum pedido gerado ainda para esta entrega.</p>
          ) : (
          <div className={ctx.bySector ? "grid gap-4 lg:grid-cols-2" : "grid gap-4"}>
            {[...bySector.entries()].map(([sectorId, sectorOrders]) => {
              const maxVersion = sectorOrders.reduce((max, o) => Math.max(max, o.current_version ?? 1), 1);
              if (!ctx.bySector) sectorOrders.sort((a, b) => (productsById[a.product_id]?.name ?? "").localeCompare(productsById[b.product_id]?.name ?? ""));
              const Card = ctx.bySector ? "div" : "details";
              const Head = ctx.bySector ? "div" : "summary";
              return (
              <Card key={sectorId} className={`rounded-lg border border-neutral-200 bg-white ${ctx.bySector ? "" : "group/all"}`}>
                <Head
                  className={
                    ctx.bySector
                      ? "flex items-center justify-between border-b border-neutral-100 px-4 py-3"
                      : "flex cursor-pointer list-none items-center justify-between px-4 py-3 group-open/all:border-b group-open/all:border-neutral-100 [&::-webkit-details-marker]:hidden"
                  }
                >
                  <span className="flex items-center gap-2 font-semibold text-neutral-900">
                    {!ctx.bySector && <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open/all:rotate-90" />}
                    {ctx.bySector ? sectorsById[sectorId]?.name : "Somatório da separação"}
                    {maxVersion > 1 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                        Versão {maxVersion}
                      </span>
                    )}
                  </span>
                  {!ctx.bySector && (
                    <span className="text-xs text-neutral-500">
                      {sectorOrders.length} produtos · <span className="group-open/all:hidden">clique para ver</span>
                      <span className="hidden group-open/all:inline">clique para recolher</span>
                    </span>
                  )}
                  {ctx.bySector && (
                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      href={`${ctx.basePath}/dia/imprimir-colaboradores?date=${deliveryDate}&sector=${sectorId}`}
                      className="flex items-center gap-1 text-xs font-medium text-orange-700 hover:text-orange-800"
                      title={`Por colaborador — ${sectorsById[sectorId]?.name}`}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Por colaborador
                    </Link>
                  </div>
                  )}
                </Head>
                <div className="divide-y divide-neutral-100">
                  {sectorOrders.map((order) => {
                    const product = productsById[order.product_id];
                    const orderContributions = contributionsByOrder.get(order.id) ?? [];
                    const contributedStoreIds = new Set(orderContributions.map((c) => c.store_id));
                    const storeRows = [
                      ...[...orderContributions]
                        .sort((a, b) => b.quantity - a.quantity)
                        .map((c) => {
                          const report = c.report_id ? reportById.get(c.report_id) : undefined;
                          return {
                            storeId: c.store_id,
                            name: storesById[c.store_id]?.name ?? "?",
                            quantity: c.quantity,
                            locked: c.locked,
                            contribution: c,
                            oldReportDate:
                              report && report.delivery_date !== order.delivery_date
                                ? formatBrDate(dateToFortalezaISO(new Date(report.created_at)))
                                : null,
                          };
                        }),
                      ...[...(scheduledStoreIdsByDate.get(order.delivery_date ?? "") ?? [])]
                        .filter((id) => carriers.has(`${id}:${order.product_id}`) && !contributedStoreIds.has(id))
                        .map((id) => ({
                          storeId: id,
                          name: storeNameById[id] ?? "?",
                          quantity: 0,
                          locked: false,
                          contribution: null as (typeof orderContributions)[number] | null,
                          oldReportDate: null as string | null,
                        }))
                        .sort((a, b) => a.name.localeCompare(b.name)),
                    ];
                    return (
                      <details key={order.id} className="group px-4 py-1.5">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                          <span className="flex items-center gap-1.5">
                            <ChevronRight className="h-3 w-3 shrink-0 text-neutral-400 transition-transform group-open:rotate-90" />
                            <span className="text-[13px] font-medium text-neutral-800">{product?.name ?? "—"}</span>
                          </span>
                          <span className="text-[13px] font-semibold text-neutral-800">
                            {product ? formatQuantity(order.quantity, orderUnitOf(product)) : order.quantity}
                          </span>
                        </summary>
                        <ul className="mt-1.5 space-y-0.5 pl-5 text-xs">
                          {storeRows.map((row) => (
                            <li key={row.storeId} className="flex items-center justify-between gap-2">
                              <span
                                className={`flex min-w-0 items-center ${row.quantity === 0 ? "text-neutral-400" : row.locked ? "font-medium text-orange-700" : "text-neutral-600"}`}
                              >
                                <span className="truncate">{row.name}</span>
                                {row.oldReportDate && (
                                  <span
                                    className="ml-1.5 rounded bg-amber-100 px-1 text-[10px] font-medium text-amber-800"
                                    title="A loja não enviou para esta entrega; usando o último pedido dela"
                                  >
                                    pedido de {row.oldReportDate}
                                  </span>
                                )}
                                {product && row.contribution && (
                                  <ContributionMenu
                                    orderId={order.id}
                                    storeId={row.storeId}
                                    locked={row.contribution.locked}
                                    currentReportId={row.contribution.report_id}
                                    unit={orderUnitOf(product)}
                                    history={historyByStoreProduct.get(`${row.storeId}:${order.product_id}`) ?? []}
                                  />
                                )}
                              </span>
                              <span className={row.quantity === 0 ? "text-neutral-400" : "text-neutral-700"}>
                                {product ? formatQuantity(row.quantity, orderUnitOf(product)) : row.quantity}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    );
                  })}
                </div>
              </Card>
              );
            })}
          </div>
          )}
        </div>
        );
      })}
    </div>
  );
}

const fmtSent = (ms: number) => {
  const d = new Date(ms);
  const day = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit" }).format(d);
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit" }).format(d);
  return `${day} às ${time}`;
};

const OSORIO_GROUPS = [
  { key: "in_time", title: "Enviaram no prazo", dot: "bg-green-500" },
  { key: "after_deadline", title: "Enviaram depois do prazo", dot: "bg-orange-400" },
  { key: "unsent", title: "Sem pedido novo — a separação usa o último pedido enviado", dot: "bg-neutral-300" },
] as const;

/** Ordem da Osório: as lojas e o envio de cada uma (data e hora) vêm antes do somatório dos produtos. */
function OsorioStoreList({ stores }: { stores: OsorioStoreRow[] }) {
  return (
    <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-4">
      {OSORIO_GROUPS.map((g) => {
        const rows = stores.filter((x) => x.group === g.key);
        if (rows.length === 0) return null;
        return (
          <div key={g.key} className="space-y-1.5">
            <p className="text-xs font-medium text-neutral-500">{g.title}</p>
            <div className={`divide-y divide-neutral-100 overflow-hidden rounded-lg border border-neutral-200 ${g.key === "unsent" ? "bg-neutral-50" : ""}`}>
              {rows.map((row) => (
                <details key={row.storeId} className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${g.dot}`} />
                    <span className="min-w-0 flex-1 truncate font-medium text-neutral-900">{row.name}</span>
                    <span className="shrink-0 text-xs text-neutral-500">
                      {g.key === "unsent"
                        ? row.at
                          ? `Não enviou · usando o de ${fmtSent(row.at)}`
                          : "Nunca enviou · fora da separação"
                        : `Enviado · ${row.at ? fmtSent(row.at) : "—"}${row.awaitingApproval ? " · aguardando aprovação" : ""}`}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-90" />
                  </summary>
                  <div className="border-t border-neutral-100 bg-white px-3 py-2">
                    {row.items.length === 0 ? (
                      <p className="text-xs text-neutral-400">Nenhum produto a enviar para esta loja nesta separação.</p>
                    ) : (
                      <ul className="space-y-0.5 text-xs">
                        {row.items.map((item) => (
                          <li key={item.name} className="flex items-center justify-between gap-2 text-neutral-600">
                            <span className="truncate">{item.name}</span>
                            <span className="shrink-0 font-medium text-neutral-800">{item.quantity}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </details>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
