import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { DayOrderPlan } from "@/lib/orders/compute-day-order-plan";
import { productsToReconcile } from "@/lib/orders/reconcile-products";
import type { ProductionOrderContribution } from "@/lib/types/database.types";

/**
 * Writes a computed plan (lib/orders/compute-day-order-plan.ts) to the
 * database: creates or updates each product's auto_route order and its
 * store contributions, respecting any admin-locked contribution. Shared by
 * the daily generator and the late-report regeneration flow.
 */
export async function applyDayOrderPlan(
  deliveryDateISO: string,
  plan: DayOrderPlan,
  options: {
    sectorId?: string;
    /** só os produtos destes setores (a geração por fábrica não mexe nas ordens da outra) */
    onlySectorIds?: Set<string>;
    /** exclui os produtos destes setores */
    exceptSectorIds?: Set<string>;
  } = {}
): Promise<{ productsUpdated: number }> {
  const admin = createAdminClient();
  const { byProduct, productsById } = plan;
  let productsUpdated = 0;

  // Produtos que já têm pedido aberto entram na revisão mesmo sem falta no plano novo: se a loja mandou um relato
  // novo com estoque acima do mínimo, o pedido antigo precisa ser cancelado ou reduzido, não ficar com o relato velho.
  const { data: openOrders } = await admin
    .from("production_orders")
    .select("product_id, sector_id")
    .eq("delivery_date", deliveryDateISO)
    .eq("source", "auto_route")
    .in("status", ["pending", "in_progress"]);
  const openSectorByProduct = new Map((openOrders ?? []).map((o) => [o.product_id as string, o.sector_id as string]));

  for (const productId of productsToReconcile(byProduct.keys(), openSectorByProduct.keys())) {
    const product = productsById.get(productId);
    const sectorId = product?.sector_id ?? openSectorByProduct.get(productId);
    if (!sectorId) continue;
    if (options.sectorId && sectorId !== options.sectorId) continue;
    if (options.onlySectorIds && !options.onlySectorIds.has(sectorId)) continue;
    if (options.exceptSectorIds?.has(sectorId)) continue;

    const fresh = byProduct.get(productId) ?? new Map<string, { quantity: number; reportId: string }>();
    // sem falta no plano e sem pedido aberto: nada a fazer
    if (fresh.size === 0 && !openSectorByProduct.has(productId)) continue;

    const { data: existingOrder } = await admin
      .from("production_orders")
      .select("*")
      .eq("delivery_date", deliveryDateISO)
      .eq("product_id", productId)
      .eq("source", "auto_route")
      .in("status", ["pending", "in_progress"])
      .maybeSingle();

    const { data: existingContributionsData } = existingOrder
      ? await admin.from("production_order_contributions").select("*").eq("order_id", existingOrder.id)
      : { data: [] as ProductionOrderContribution[] };
    const existingContributions = (existingContributionsData ?? []) as ProductionOrderContribution[];
    const existingByStore = new Map(existingContributions.map((c) => [c.store_id, c]));

    // locked contributions are frozen by an admin — keep them exactly as is
    const finalStoreIds = new Set<string>([
      ...fresh.keys(),
      ...existingContributions.filter((c) => c.locked).map((c) => c.store_id),
    ]);

    let total = 0;
    for (const storeId of finalStoreIds) {
      const existing = existingByStore.get(storeId);
      total += existing?.locked ? existing.quantity : (fresh.get(storeId)?.quantity ?? 0);
    }

    if (total <= 0) {
      if (existingOrder) {
        await admin.from("production_orders").update({ status: "cancelled" }).eq("id", existingOrder.id);
      }
      continue;
    }

    const generatedAt = new Date().toISOString();

    let orderId = existingOrder?.id;
    if (orderId) {
      await admin.from("production_orders").update({ quantity: total, generated_at: generatedAt }).eq("id", orderId);
    } else {
      const { data: inserted, error } = await admin
        .from("production_orders")
        .insert({
          product_id: productId,
          sector_id: sectorId,
          delivery_date: deliveryDateISO,
          source: "auto_route",
          status: "pending",
          priority: "medium",
          quantity: total,
          requested_by: null,
          generated_at: generatedAt,
        })
        .select("id")
        .single();
      if (error || !inserted) continue;
      orderId = inserted.id;
    }

    for (const storeId of finalStoreIds) {
      const existing = existingByStore.get(storeId);
      if (existing?.locked) continue; // untouched

      const contribution = fresh.get(storeId);
      if (!contribution) continue;

      await admin.from("production_order_contributions").upsert(
        {
          order_id: orderId,
          store_id: storeId,
          sector_id: sectorId,
          quantity: contribution.quantity,
          report_id: contribution.reportId,
          locked: false,
        },
        { onConflict: "order_id,store_id" }
      );
    }

    for (const [storeId, existing] of existingByStore) {
      if (existing.locked) continue;
      if (!fresh.has(storeId)) {
        await admin
          .from("production_order_contributions")
          .delete()
          .eq("order_id", orderId)
          .eq("store_id", storeId);
      }
    }

    productsUpdated += 1;
  }

  return { productsUpdated };
}
