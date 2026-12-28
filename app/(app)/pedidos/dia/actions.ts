"use server";

import { revalidatePath } from "next/cache";
import { requireOrdersAccess } from "@/lib/auth/get-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateDayOrders } from "@/lib/orders/generate-day-orders";
import { regenerateSectorDayOrder } from "@/lib/orders/regenerate-day-order";
import { fortalezaDateISO } from "@/lib/dates";
import { OSORIO_ORDERS, RUI_ORDERS, osorioOrdersFor } from "@/lib/orders/units";
import { parseBrand } from "@/lib/stores/brand";
import { loadUnitScope } from "@/lib/orders/unit-scope";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { getUndecidedLateReports, groupLateReports } from "@/lib/orders/late-reports";
import { deliveryDatesProducedOn } from "@/lib/delivery-schedule";
import { includeStoreInDayOrder, type IncludeStoreResult } from "@/lib/orders/include-store-in-day-order";
import { summarizeSubmissions, type StoreSubmission } from "@/lib/orders/store-submissions";
import {
  manualContributionSchema,
  clearContributionSchema,
  lateStoreSchema,
} from "@/lib/validations/manual-contribution";

function revalidateOrdersPaths() {
  for (const base of ["/pedidos", "/pedidos-osorio"]) {
    revalidatePath(base);
    revalidatePath(`${base}/dia`);
  }
  revalidatePath("/pedidos-osorio", "layout");
}

/**
 * "Atualizar ordem de produção": orders are generated automatically each
 * production day, so this is how late reports get accepted — every undecided
 * late report is included by regenerating its sector/day order (versioned,
 * with the decision recorded). Then brings today's orders up to date with every report received:
 * generating the ones that don't exist yet and completing the ones that were built from an
 * incomplete read of the reports.
 */
export async function updateDayOrders(
  unit: "rui" | "osorio" = "rui",
  brand?: string
): Promise<{ ok?: boolean; error?: string; movedProducts?: number }> {
  const { userId } = await requireOrdersAccess(unit);
  // lojas, envios e decisões só o admin lê/grava pelo acesso de quem está logado (RLS): quem tem o menu usa o servidor
  const supabase = createAdminClient();
  // the late reports accepted here are only those of the stores of the screen that asked
  const osorioBrand = unit === "osorio" ? parseBrand(brand) : null;
  const scope = await loadUnitScope(supabase, unit === "osorio" ? (osorioBrand ? osorioOrdersFor(osorioBrand) : OSORIO_ORDERS) : RUI_ORDERS);
  const admin = createAdminClient();

  // a product moved to another sector (e.g. from Confeitaria to Pães) must show up in the new
  // sector's order: open orders and their store contributions follow the product's current sector
  let movedProducts = 0;
  try {
    const openOrders = await fetchAll<{ id: string; product_id: string; sector_id: string }>((from, to) =>
      admin
        .from("production_orders")
        .select("id, product_id, sector_id")
        .eq("source", "auto_route")
        .in("status", ["pending", "in_progress"])
        .order("id")
        .range(from, to)
    );
    const productIds = [...new Set(openOrders.map((o) => o.product_id))];
    const { data: currentProducts } = productIds.length
      ? await admin.from("products").select("id, sector_id").in("id", productIds)
      : { data: [] as { id: string; sector_id: string }[] };
    const sectorByProduct = new Map((currentProducts ?? []).map((p) => [p.id as string, p.sector_id as string]));
    const moved = new Set<string>();
    for (const order of openOrders) {
      const sectorId = sectorByProduct.get(order.product_id);
      if (!sectorId || sectorId === order.sector_id) continue;
      await admin.from("production_orders").update({ sector_id: sectorId }).eq("id", order.id);
      await admin.from("production_order_contributions").update({ sector_id: sectorId }).eq("order_id", order.id);
      moved.add(order.product_id);
    }
    movedProducts = moved.size;
  } catch {
    return { error: "Não foi possível atualizar. Tente novamente." };
  }

  for (const group of groupLateReports(await getUndecidedLateReports(scope))) {
    const reportIds = group.items.map((item) => item.reportId);
    const storeNames = [...new Set(group.items.map((item) => item.storeName))];

    await regenerateSectorDayOrder(
      group.sectorId,
      group.deliveryDate,
      new Set(),
      `Inclui pedido(s) atrasado(s): ${storeNames.join(", ")}`,
      userId
    );

    await supabase.from("late_report_decisions").insert(
      reportIds.map((report_id) => ({
        report_id,
        sector_id: group.sectorId,
        delivery_date: group.deliveryDate,
        decision: "regenerated" as const,
        decided_by: userId,
      }))
    );
    // store_stock_reports has no update RLS policy, so this must go through the admin client
    await admin.from("store_stock_reports").update({ late_acknowledged: true }).in("id", reportIds);
  }

  // every late report was decided above, so generating from all reports is consistent with the
  // decisions (refused ones stay out, locked contributions stay as the admin set them)
  for (const deliveryDate of deliveryDatesProducedOn(fortalezaDateISO(), unit)) {
    await generateDayOrders(deliveryDate, unit);
  }

  revalidateOrdersPaths();
  return { ok: true, movedProducts };
}

/** Pins a store's contribution to a specific past report instead of its latest one. */
export async function setManualContribution(formData: FormData) {
  await requireOrdersAccess();

  const parsed = manualContributionSchema.safeParse({
    order_id: formData.get("order_id"),
    store_id: formData.get("store_id"),
    report_id: formData.get("report_id"),
  });
  if (!parsed.success) return;
  const { order_id, store_id, report_id } = parsed.data;

  const admin = createAdminClient();

  const [{ data: order }, { data: contribution }, { data: report }] = await Promise.all([
    admin.from("production_orders").select("*").eq("id", order_id).single(),
    admin.from("production_order_contributions").select("*").eq("order_id", order_id).eq("store_id", store_id).single(),
    admin.from("store_stock_reports").select("*").eq("id", report_id).single(),
  ]);
  if (!order || !contribution || !report) return;

  const { data: min } = await admin
    .from("store_product_mins")
    .select("*")
    .eq("store_id", store_id)
    .eq("product_id", order.product_id)
    .maybeSingle();

  const newQuantity = Math.max(0, Math.round(((min?.min_quantity ?? 0) - report.quantity_reported) * 1000) / 1000);

  await admin
    .from("production_order_contributions")
    .update({ quantity: newQuantity, report_id: report.id, locked: true })
    .eq("order_id", order_id)
    .eq("store_id", store_id);

  await admin
    .from("production_orders")
    .update({ quantity: order.quantity + (newQuantity - contribution.quantity) })
    .eq("id", order_id);

  revalidateOrdersPaths();
}

/** Reverts a store's contribution back to following its latest report automatically. */
export async function clearManualContribution(formData: FormData) {
  await requireOrdersAccess();

  const parsed = clearContributionSchema.safeParse({
    order_id: formData.get("order_id"),
    store_id: formData.get("store_id"),
  });
  if (!parsed.success) return;
  const { order_id, store_id } = parsed.data;

  const admin = createAdminClient();

  const [{ data: order }, { data: contribution }] = await Promise.all([
    admin.from("production_orders").select("*").eq("id", order_id).single(),
    admin.from("production_order_contributions").select("*").eq("order_id", order_id).eq("store_id", store_id).single(),
  ]);
  if (!order || !contribution) return;

  const [{ data: min }, { data: latestReport }] = await Promise.all([
    admin
      .from("store_product_mins")
      .select("*")
      .eq("store_id", store_id)
      .eq("product_id", order.product_id)
      .maybeSingle(),
    admin
      .from("store_stock_reports")
      .select("*")
      .eq("store_id", store_id)
      .eq("product_id", order.product_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const newQuantity = latestReport
    ? Math.max(0, Math.round(((min?.min_quantity ?? 0) - latestReport.quantity_reported) * 1000) / 1000)
    : 0;

  if (newQuantity <= 0 || !latestReport) {
    await admin
      .from("production_order_contributions")
      .delete()
      .eq("order_id", order_id)
      .eq("store_id", store_id);

    const remaining = order.quantity - contribution.quantity;
    await admin
      .from("production_orders")
      .update(remaining <= 0 ? { status: "cancelled" as const } : { quantity: remaining })
      .eq("id", order_id);
  } else {
    await admin
      .from("production_order_contributions")
      .update({ quantity: newQuantity, report_id: latestReport.id, locked: false })
      .eq("order_id", order_id)
      .eq("store_id", store_id);

    await admin
      .from("production_orders")
      .update({ quantity: order.quantity + (newQuantity - contribution.quantity) })
      .eq("id", order_id);
  }

  revalidateOrdersPaths();
}

/** "Não considerar o pedido": keeps the current order and keeps this store's late report out of every future regeneration. */
export async function dismissLateStore(formData: FormData) {
  const { userId } = await requireOrdersAccess();
  const parsed = lateStoreSchema.safeParse({
    store_id: formData.get("store_id"),
    delivery_date: formData.get("delivery_date"),
  });
  if (!parsed.success) return;

  const rows = (await getUndecidedLateReports()).filter(
    (r) => r.storeId === parsed.data.store_id && r.deliveryDate === parsed.data.delivery_date
  );
  if (rows.length === 0) return;

  const supabase = createAdminClient();
  await supabase.from("late_report_decisions").insert(
    rows.map((r) => ({
      report_id: r.reportId,
      sector_id: r.sectorId,
      delivery_date: r.deliveryDate,
      decision: "kept" as const,
      decided_by: userId,
    }))
  );
  // store_stock_reports has no update RLS policy, so this must go through the admin client
  await createAdminClient()
    .from("store_stock_reports")
    .update({ late_acknowledged: true })
    .in("id", rows.map((r) => r.reportId));

  revalidateOrdersPaths();
}

/**
 * "Atualizar ordem de produção" for one store's late order: regenerates each affected
 * sector's order (versioned) including this store's late reports; other stores' still-undecided
 * late reports stay out until they are decided themselves.
 */
export async function includeLateStore(formData: FormData) {
  const { userId } = await requireOrdersAccess();
  const parsed = lateStoreSchema.safeParse({
    store_id: formData.get("store_id"),
    delivery_date: formData.get("delivery_date"),
  });
  if (!parsed.success) return;

  const undecided = await getUndecidedLateReports();
  const mine = undecided.filter(
    (r) => r.storeId === parsed.data.store_id && r.deliveryDate === parsed.data.delivery_date
  );
  if (mine.length === 0) return;

  const supabase = createAdminClient();
  const sectorIds = [...new Set(mine.map((r) => r.sectorId))];

  for (const sectorId of sectorIds) {
    const others = undecided
      .filter(
        (r) =>
          r.sectorId === sectorId &&
          r.deliveryDate === parsed.data.delivery_date &&
          r.storeId !== parsed.data.store_id
      )
      .map((r) => r.reportId);

    await regenerateSectorDayOrder(
      sectorId,
      parsed.data.delivery_date,
      new Set(others),
      `Inclui pedido atrasado: ${mine[0].storeName}`,
      userId
    );
  }

  await supabase.from("late_report_decisions").insert(
    mine.map((r) => ({
      report_id: r.reportId,
      sector_id: r.sectorId,
      delivery_date: r.deliveryDate,
      decision: "regenerated" as const,
      decided_by: userId,
    }))
  );
  await createAdminClient()
    .from("store_stock_reports")
    .update({ late_acknowledged: true })
    .in("id", mine.map((r) => r.reportId));

  revalidateOrdersPaths();
}

/**
 * Histórico de pedidos (Osório): inclui à mão o pedido de uma loja na ordem de separação de um dia, mesmo depois do
 * dia da entrega — para entregas em que o envio da loja ficou de fora (atrasado e não aceito) ou não foi concluído.
 * Só a quantidade dessa loja entra; os envios atrasados dela ficam como decididos ("incluído").
 */
export async function includeStoreInDay(
  storeId: string,
  deliveryDate: string,
  brand?: string
): Promise<{ error?: string; result?: IncludeStoreResult }> {
  const { userId } = await requireOrdersAccess("osorio");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) return { error: "Data inválida." };

  const admin = createAdminClient();
  const osorioBrand = parseBrand(brand);
  const scope = await loadUnitScope(admin, osorioBrand ? osorioOrdersFor(osorioBrand) : OSORIO_ORDERS);
  if (!scope.storeIds.has(storeId)) return { error: "Esta loja não faz parte dos Pedidos Osório." };

  let result: IncludeStoreResult;
  try {
    result = await includeStoreInDayOrder(storeId, deliveryDate);
  } catch {
    return { error: "Não foi possível incluir o pedido. Tente novamente." };
  }
  if (result.sentAt === null) return { error: "Esta loja ainda não enviou nenhum pedido." };

  await settleIncludedLateReports(admin, userId, storeId, deliveryDate);

  revalidateOrdersPaths();
  return { result };
}

/** Os envios atrasados da loja para a entrega passam a "decididos": foram incluídos (só o escolhido, quando há um). */
async function settleIncludedLateReports(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  storeId: string,
  deliveryDate: string,
  submissionId?: string
) {
  let query = admin
    .from("store_stock_reports")
    .select("id, product_id")
    .eq("store_id", storeId)
    .eq("delivery_date", deliveryDate)
    .or("late_for_order_id.not.is.null,late_without_order.eq.true")
    .eq("late_acknowledged", false);
  if (submissionId) query = query.eq("submission_id", submissionId);
  const { data: late } = await query;
  if (late?.length) {
    const { data: products } = await admin.from("products").select("id, sector_id").in("id", [...new Set(late.map((r) => r.product_id as string))]);
    const sectorByProduct = new Map((products ?? []).map((p) => [p.id as string, p.sector_id as string]));
    await admin.from("late_report_decisions").insert(
      late
        .filter((r) => sectorByProduct.has(r.product_id as string))
        .map((r) => ({
          report_id: r.id as string,
          sector_id: sectorByProduct.get(r.product_id as string) as string,
          delivery_date: deliveryDate,
          decision: "regenerated" as const,
          decided_by: userId,
        }))
    );
    await admin.from("store_stock_reports").update({ late_acknowledged: true }).in("id", late.map((r) => r.id as string));
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A loja é desta tela de Pedidos Osório (e da marca da aba)? */
async function isStoreOfScreen(admin: ReturnType<typeof createAdminClient>, storeId: string, brand?: string) {
  const osorioBrand = parseBrand(brand);
  const scope = await loadUnitScope(admin, osorioBrand ? osorioOrdersFor(osorioBrand) : OSORIO_ORDERS);
  return scope.storeIds.has(storeId);
}

/** Os últimos envios de uma loja, para escolher qual colocar numa ordem de separação. */
export async function listStoreSubmissions(
  storeId: string,
  brand?: string
): Promise<{ error?: string; submissions?: StoreSubmission[]; storeDates?: string[] }> {
  await requireOrdersAccess("osorio");
  const admin = createAdminClient();
  if (!UUID.test(storeId) || !(await isStoreOfScreen(admin, storeId, brand))) return { error: "Esta loja não faz parte dos Pedidos Osório." };

  const ROWS = 1000;
  const [{ data: reports }, { data: mins }, { data: openOrders }] = await Promise.all([
    admin
      .from("store_stock_reports")
      .select("id, submission_id, created_at, delivery_date, product_id, quantity_reported")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(ROWS),
    admin.from("store_product_mins").select("product_id, min_quantity").eq("store_id", storeId),
    admin
      .from("production_orders")
      .select("id, delivery_date")
      .eq("source", "auto_route")
      .in("status", ["pending", "in_progress"])
      .gte("delivery_date", fortalezaDateISO())
      .limit(ROWS),
  ]);

  const dateByOrder = new Map((openOrders ?? []).map((o) => [o.id as string, o.delivery_date as string]));
  const orderIds = [...dateByOrder.keys()];
  const contributions: { order_id: string; report_id: string | null }[] = [];
  for (let i = 0; i < orderIds.length; i += 100) {
    const { data } = await admin
      .from("production_order_contributions")
      .select("order_id, report_id")
      .eq("store_id", storeId)
      .in("order_id", orderIds.slice(i, i + 100));
    contributions.push(...(data ?? []));
  }

  const used = contributions.map((c) => ({ reportId: c.report_id, deliveryDate: dateByOrder.get(c.order_id)! }));
  return {
    submissions: summarizeSubmissions(reports ?? [], mins ?? [], used, (reports ?? []).length === ROWS),
    storeDates: [...new Set(used.map((u) => u.deliveryDate))].sort(),
  };
}

/**
 * Coloca o envio escolhido na ordem de separação de uma data (hoje ou programada), mesmo que não seja dia de rota da
 * loja. Só entram as quantidades dessa loja.
 */
export async function addSubmissionToSeparation(
  storeId: string,
  submissionId: string,
  deliveryDate: string,
  brand?: string
): Promise<{ error?: string; result?: IncludeStoreResult }> {
  const { userId } = await requireOrdersAccess("osorio");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate) || deliveryDate < fortalezaDateISO()) {
    return { error: "Escolha a data de hoje ou uma data futura." };
  }
  const admin = createAdminClient();
  if (!UUID.test(storeId) || !UUID.test(submissionId) || !(await isStoreOfScreen(admin, storeId, brand))) {
    return { error: "Esta loja não faz parte dos Pedidos Osório." };
  }

  let result: IncludeStoreResult;
  try {
    result = await includeStoreInDayOrder(storeId, deliveryDate, { submissionId });
  } catch {
    return { error: "Não foi possível adicionar o pedido. Tente novamente." };
  }
  if (result.sentAt === null) return { error: "Envio não encontrado, ou a loja não tem estoque mínimo cadastrado." };

  await settleIncludedLateReports(admin, userId, storeId, deliveryDate, submissionId);
  revalidateOrdersPaths();
  return { result };
}
