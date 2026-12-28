import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { fortalezaDateISO, weekdayOfISODate } from "@/lib/dates";
import { productionDateForDelivery } from "@/lib/delivery-schedule";
import { storeReceivesCookChill } from "@/lib/orders/cook-chill";
import type { Product, ProductionOrder, StoreDeliveryDay, StoreProductMin, StoreStockReport } from "@/lib/types/database.types";

export type IncludeStoreResult = {
  /** produtos que receberam a quantidade da loja */
  products: number;
  /** de qual envio vieram as quantidades (null: a loja não tinha nenhum envio) */
  sentAt: string | null;
  /** o envio é de outro dia de entrega (a loja não enviou para este dia) */
  fromAnotherDelivery: boolean;
  /** produtos em falta que ficaram de fora por serem Cook & Chill numa entrega da rota sem Cook & Chill */
  skippedCookChill: number;
};

/**
 * Inclui, à mão, o pedido de uma loja na ordem de separação de um dia — mesmo depois do dia da entrega, para as
 * entregas em que o envio ficou de fora (atrasado, não aceito) ou não foi concluído. Só entram as quantidades DESTA
 * loja (faltante = mínimo − estoque informado); as outras lojas e as ordens já separadas ficam como estão.
 *
 * Usa o último envio da loja para a entrega; se não houver, o último envio dela em qualquer data. Cada produto soma
 * numa ordem ainda aberta do dia; se a ordem já foi concluída (ou não existe), nasce uma ordem nova só com a
 * quantidade da loja. A contribuição fica travada (o administrador a escolheu), como nas outras inclusões manuais.
 *
 * Com `submissionId`, usa exatamente o envio escolhido e aceita qualquer data, também uma que não é da rota da loja
 * ou que ainda vai ser gerada. Uma ordem de data futura nasce sem a marca de "gerada": com a marca, o banco trataria
 * como atrasado todo envio que as lojas mandassem depois para essa data.
 */
export async function includeStoreInDayOrder(
  storeId: string,
  deliveryDateISO: string,
  options: { submissionId?: string; todayISO?: string } = {}
): Promise<IncludeStoreResult> {
  const admin = createAdminClient();
  const nothing: IncludeStoreResult = { products: 0, sentAt: null, fromAnotherDelivery: false, skippedCookChill: 0 };
  // a separação dessa entrega já começou (hoje ou antes)?
  const started = productionDateForDelivery(deliveryDateISO, "osorio") <= (options.todayISO ?? fortalezaDateISO());

  const [{ data: minRows }, { data: dayMarks }] = await Promise.all([
    admin.from("store_product_mins").select("*").eq("store_id", storeId),
    admin.from("store_delivery_days").select("*").eq("store_id", storeId),
  ]);
  const mins = new Map(((minRows ?? []) as StoreProductMin[]).map((m) => [m.product_id, Number(m.min_quantity)]));
  if (mins.size === 0) return nothing;

  // o envio: o escolhido; sem escolha, o último da loja para esta entrega, senão o último de todos
  const loadChosen = async (submissionId: string) => {
    const { data } = await admin.from("store_stock_reports").select("*").eq("store_id", storeId).eq("submission_id", submissionId).limit(1).maybeSingle();
    return data as StoreStockReport | null;
  };
  const loadLatest = async (forDate: boolean) => {
    let query = admin.from("store_stock_reports").select("*").eq("store_id", storeId).order("created_at", { ascending: false }).limit(1);
    if (forDate) query = query.eq("delivery_date", deliveryDateISO);
    const { data } = await query.maybeSingle();
    return data as StoreStockReport | null;
  };
  let latest = options.submissionId ? await loadChosen(options.submissionId) : await loadLatest(true);
  const fromAnotherDelivery = options.submissionId ? latest?.delivery_date !== deliveryDateISO : latest === null;
  if (!latest && !options.submissionId) latest = await loadLatest(false);
  if (!latest) return nothing;

  const { data: submissionRows } = await admin.from("store_stock_reports").select("*").eq("submission_id", latest.submission_id);
  const reports = (submissionRows ?? []) as StoreStockReport[];

  const productIds = [...new Set(reports.map((r) => r.product_id))].filter((id) => mins.has(id));
  const { data: productRows } = productIds.length ? await admin.from("products").select("*").in("id", productIds) : { data: [] as Product[] };
  const productsById = new Map(((productRows ?? []) as Product[]).map((p) => [p.id, p]));

  // Cook & Chill: a loja não recebe as proteínas nas entregas sem Cook & Chill. Num envio escolhido para um dia fora
  // da rota (entrega extra) vai tudo o que a loja pediu
  const days = (dayMarks ?? []) as StoreDeliveryDay[];
  const weekday = weekdayOfISODate(deliveryDateISO);
  const extraDelivery = !!options.submissionId && !days.some((d) => d.weekday === weekday);
  const receivesCookChill = extraDelivery || storeReceivesCookChill(days, weekday);

  const { data: openOrders } = await admin
    .from("production_orders")
    .select("*")
    .eq("delivery_date", deliveryDateISO)
    .eq("source", "auto_route")
    .in("status", ["pending", "in_progress"])
    .in("product_id", productIds.length ? productIds : ["00000000-0000-0000-0000-000000000000"]);
  const openByProduct = new Map(((openOrders ?? []) as ProductionOrder[]).map((o) => [o.product_id, o]));

  let included = 0;
  let skippedCookChill = 0;
  const generatedAt = new Date().toISOString();
  for (const report of reports) {
    const product = productsById.get(report.product_id);
    const min = mins.get(report.product_id);
    if (!product || min === undefined) continue;
    const deficit = Math.max(0, Math.round((min - Number(report.quantity_reported)) * 1000) / 1000);
    if (deficit <= 0) continue;
    if (product.cook_chill && !receivesCookChill) {
      skippedCookChill += 1;
      continue;
    }

    const open = openByProduct.get(report.product_id);
    let orderId = open?.id;
    if (open) {
      const { data: existing } = await admin.from("production_order_contributions").select("*").eq("order_id", open.id).eq("store_id", storeId).maybeSingle();
      const previous = existing ? Number(existing.quantity) : 0;
      await admin.from("production_orders").update({ quantity: Number(open.quantity) - previous + deficit, generated_at: open.generated_at ?? (started ? generatedAt : null) }).eq("id", open.id);
    } else {
      const { data: inserted, error } = await admin
        .from("production_orders")
        .insert({
          product_id: report.product_id,
          sector_id: product.sector_id,
          delivery_date: deliveryDateISO,
          source: "auto_route",
          status: "pending",
          priority: "medium",
          quantity: deficit,
          requested_by: null,
          generated_at: started ? generatedAt : null,
        })
        .select("id")
        .single();
      if (error || !inserted) continue;
      orderId = inserted.id as string;
    }
    await admin.from("production_order_contributions").upsert(
      { order_id: orderId, store_id: storeId, sector_id: product.sector_id, quantity: deficit, report_id: report.id, locked: true },
      { onConflict: "order_id,store_id" }
    );
    included += 1;
  }

  return { products: included, sentAt: latest.created_at, fromAnotherDelivery, skippedCookChill };
}
