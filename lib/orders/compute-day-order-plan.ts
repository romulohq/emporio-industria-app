import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { weekdayOfISODate } from "@/lib/dates";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { storeReceivesCookChill } from "@/lib/orders/cook-chill";
import type { Product, StoreDeliveryDay, StoreProductMin, StoreStockReport } from "@/lib/types/database.types";

export type PlannedContribution = { quantity: number; reportId: string };

export type DayOrderPlan = {
  /** product_id -> store_id -> deficit computed from that store's report for this exact cycle */
  byProduct: Map<string, Map<string, PlannedContribution>>;
  productsById: Map<string, Product>;
};

/** Stores of the Osório de Paiva routes (store -> route -> unit). */
async function loadOsorioStoreIds(admin: ReturnType<typeof createAdminClient>): Promise<Set<string>> {
  const { data: unit } = await admin.from("production_units").select("id").eq("slug", "osorio-de-paiva").maybeSingle();
  if (!unit) return new Set();
  const { data: routes } = await admin.from("delivery_routes").select("id").eq("unit_id", unit.id);
  const routeIds = (routes ?? []).map((r) => r.id as string);
  if (routeIds.length === 0) return new Set();
  const { data: stores } = await admin.from("stores").select("id").in("route_id", routeIds);
  return new Set((stores ?? []).map((s) => s.id as string));
}

/**
 * Computes what a day's auto_route orders should look like — the same
 * calculation lib/orders/generate-day-orders.ts writes to the database —
 * without writing anything. Shared by the daily generator and by the
 * late-report diff/regeneration flow (lib/orders/diff-day-orders.ts).
 *
 * `excludeReportIds` lets a caller ask "what if this specific report never
 * arrived" — used when an admin unchecks a late store before regenerating.
 */
export async function computeDayOrderPlan(
  deliveryDateISO: string,
  options: {
    excludeReportIds?: Set<string>;
    /** só as lojas de uma fábrica (a geração diária roda uma vez por fábrica, cada uma no seu calendário) */
    unit?: "rui" | "osorio";
  } = {}
): Promise<DayOrderPlan> {
  const admin = createAdminClient();
  const weekday = weekdayOfISODate(deliveryDateISO);

  const { data: dayStores } = await admin
    .from("store_delivery_days")
    .select("store_id")
    .eq("weekday", weekday);

  let storeIds = [...new Set((dayStores ?? []).map((d) => d.store_id as string))];
  if (options.unit) {
    const osorioStoreIds = await loadOsorioStoreIds(admin);
    storeIds = storeIds.filter((id) => (options.unit === "osorio") === osorioStoreIds.has(id));
  }
  if (storeIds.length === 0) return { byProduct: new Map(), productsById: new Map() };

  // a store has ~70 minimums and a day has 18+ stores: far past the 1000-row cap of a single request
  const minRows = await fetchAll<StoreProductMin>((from, to) =>
    admin
      .from("store_product_mins")
      .select("*")
      .in("store_id", storeIds)
      .order("store_id")
      .order("product_id")
      .range(from, to)
  );
  if (minRows.length === 0) return { byProduct: new Map(), productsById: new Map() };

  const productIds = [...new Set(minRows.map((m) => m.product_id))];

  const [{ data: products }, reports] = await Promise.all([
    admin.from("products").select("*").in("id", productIds),
    fetchAll<StoreStockReport>((from, to) =>
      admin
        .from("store_stock_reports")
        .select("*")
        .eq("delivery_date", deliveryDateISO)
        .in("store_id", storeIds)
        .in("product_id", productIds)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to)
    ),
  ]);

  const productsById = new Map(((products ?? []) as Product[]).map((p) => [p.id, p]));

  // a late report the admin chose not to consider stays out of every regeneration
  // (unless a later decision included it)
  const { data: decisions } = await admin
    .from("late_report_decisions")
    .select("report_id, decision, decided_at")
    .eq("delivery_date", deliveryDateISO)
    .order("decided_at", { ascending: true });
  const lastDecision = new Map<string, string>();
  for (const d of (decisions ?? []) as { report_id: string; decision: string }[]) lastDecision.set(d.report_id, d.decision);
  const excludeIds = new Set<string>(options.excludeReportIds ?? []);
  for (const [reportId, decision] of lastDecision) if (decision === "kept") excludeIds.add(reportId);
  const latestReportByStoreProduct = new Map<string, StoreStockReport>();
  for (const report of (reports ?? []) as StoreStockReport[]) {
    if (excludeIds.has(report.id)) continue;
    const key = `${report.store_id}:${report.product_id}`;
    if (!latestReportByStoreProduct.has(key)) latestReportByStoreProduct.set(key, report);
  }

  // A store with no report at all for this cycle falls back to its most recent
  // earlier submission (whole submission, any past cycle) instead of dropping
  // out of the order. Reports for later cycles are never used.
  // Osório stores use the last order they sent, whichever delivery it was marked for (even a later one):
  // the monitor flags them while the order is running on an old submission.
  const storesWithCycleReport = new Set([...latestReportByStoreProduct.values()].map((r) => r.store_id));
  const fallbackStoreIds = storeIds.filter((id) => !storesWithCycleReport.has(id));
  if (fallbackStoreIds.length > 0) {
    const osorioStoreIds = await loadOsorioStoreIds(admin);
    const anyDate = fallbackStoreIds.filter((id) => osorioStoreIds.has(id));
    const earlierOnly = fallbackStoreIds.filter((id) => !osorioStoreIds.has(id));

    const loadOlder = (ids: string[], onlyEarlier: boolean) =>
      fetchAll<StoreStockReport>((from, to) => {
        const query = admin
          .from("store_stock_reports")
          .select("*")
          .in("store_id", ids)
          .in("product_id", productIds);
        return (onlyEarlier ? query.or(`delivery_date.is.null,delivery_date.lt.${deliveryDateISO}`) : query)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to);
      });

    const [olderRows, anyDateRows] = await Promise.all([
      earlierOnly.length ? loadOlder(earlierOnly, true) : Promise.resolve([] as StoreStockReport[]),
      anyDate.length ? loadOlder(anyDate, false) : Promise.resolve([] as StoreStockReport[]),
    ]);

    const submissionByStore = new Map<string, string>();
    for (const report of [...olderRows, ...anyDateRows]) {
      if (excludeIds.has(report.id)) continue;
      const submissionId = submissionByStore.get(report.store_id) ?? report.submission_id;
      submissionByStore.set(report.store_id, submissionId);
      if (report.submission_id !== submissionId) continue;
      const key = `${report.store_id}:${report.product_id}`;
      if (!latestReportByStoreProduct.has(key)) latestReportByStoreProduct.set(key, report);
    }
  }

  // Cook & Chill (só Osório): a loja não recebe as proteínas nas entregas sem Cook & Chill na grade de rotas
  const skipCookChill = new Set<string>();
  if ([...productsById.values()].some((p) => p.cook_chill)) {
    const osorioStoreIds = await loadOsorioStoreIds(admin);
    const { data: dayMarks } = await admin.from("store_delivery_days").select("store_id, weekday, cook_chill").in("store_id", storeIds);
    const marksByStore = new Map<string, StoreDeliveryDay[]>();
    for (const d of (dayMarks ?? []) as StoreDeliveryDay[]) {
      marksByStore.set(d.store_id, [...(marksByStore.get(d.store_id) ?? []), d]);
    }
    for (const id of storeIds) {
      if (osorioStoreIds.has(id) && !storeReceivesCookChill(marksByStore.get(id) ?? [], weekday)) skipCookChill.add(id);
    }
  }

  const byProduct = new Map<string, Map<string, PlannedContribution>>();
  for (const min of minRows) {
    if (skipCookChill.has(min.store_id) && productsById.get(min.product_id)?.cook_chill) continue;
    const report = latestReportByStoreProduct.get(`${min.store_id}:${min.product_id}`);
    if (!report) continue;

    const deficit = Math.max(0, Math.round((min.min_quantity - report.quantity_reported) * 1000) / 1000);
    if (deficit <= 0) continue;

    const storesMap = byProduct.get(min.product_id) ?? new Map<string, PlannedContribution>();
    storesMap.set(min.store_id, { quantity: deficit, reportId: report.id });
    byProduct.set(min.product_id, storesMap);
  }

  return { byProduct, productsById };
}
