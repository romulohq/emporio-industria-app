"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { isWholeUnit, stockReportRowSchema } from "@/lib/validations/stock-report";
import { computeCurrentCycle } from "@/lib/delivery-schedule";
import { loadOsorioScope, ruleForStore } from "@/lib/orders/osorio-scope";
import { storeReceivesCookChill } from "@/lib/orders/cook-chill";
import { flagLateWithoutOrder } from "@/lib/orders/late-without-order";
import { compareSectorNames } from "@/lib/format/sectors";
import { orderUnitOf } from "@/lib/orders/units";
import { sectorShownToStore } from "@/lib/stores/brand";
import type { StoreDeliveryDay } from "@/lib/types/database.types";

export type SentReport = {
  storeName: string;
  /** ISO timestamp of when the report was sent */
  sentAt: string;
  groups: { sectorName: string; items: { name: string; unit: string; quantity: number }[] }[];
};

export type SubmitState = { error?: string; success?: boolean; report?: SentReport } | undefined;

export async function submitStockReport(
  token: string,
  _prevState: SubmitState,
  formData: FormData
): Promise<SubmitState> {
  const admin = createAdminClient();

  const { data: store } = await admin
    .from("stores")
    .select("id, name, active, route_id")
    .eq("access_token", token)
    .single();

  if (!store || !store.active) {
    return { error: "Link inválido ou loja inativa." };
  }

  const { data: allowedMins } = await admin
    .from("store_product_mins")
    .select("product_id")
    .eq("store_id", store.id);

  const allowedProductIds = new Set((allowedMins ?? []).map((m) => m.product_id));

  const { data: deliveryDays } = await admin
    .from("store_delivery_days")
    .select("*")
    .eq("store_id", store.id);

  const osorioScope = await loadOsorioScope(admin);
  const cycle = computeCurrentCycle(((deliveryDays ?? []) as StoreDeliveryDay[]).map((d) => d.weekday), new Date(), ruleForStore(osorioScope, store.id));

  // Osório: entrega sem Cook & Chill não aceita as proteínas do Cook & Chill (o formulário já as bloqueia; isto protege o envio)
  const blockedProductIds = new Set<string>();
  if (!storeReceivesCookChill((deliveryDays ?? []) as StoreDeliveryDay[], cycle?.deliveryWeekday) && allowedProductIds.size > 0) {
    const { data: unit } = await admin.from("production_units").select("id").eq("slug", "osorio-de-paiva").maybeSingle();
    const { data: osorioRoutes } = unit ? await admin.from("delivery_routes").select("id").eq("unit_id", unit.id) : { data: [] };
    const isOsorioStore = !!store.route_id && (osorioRoutes ?? []).some((r) => r.id === store.route_id);
    if (isOsorioStore) {
      const { data: cookChillProducts } = await admin
        .from("products")
        .select("id")
        .in("id", [...allowedProductIds])
        .eq("cook_chill", true);
      for (const p of cookChillProducts ?? []) blockedProductIds.add(p.id as string);
    }
  }

  // Empório Café (Osório) não vende pão: o formulário já esconde o setor de pães; isto protege o envio
  if (allowedProductIds.size > 0) {
    const { data: unit } = await admin.from("production_units").select("id").eq("slug", "osorio-de-paiva").maybeSingle();
    const { data: osorioRoutes } = unit ? await admin.from("delivery_routes").select("id").eq("unit_id", unit.id) : { data: [] };
    if (!!store.route_id && (osorioRoutes ?? []).some((r) => r.id === store.route_id)) {
      const { data: allowedProducts } = await admin.from("products").select("id, sector_id").in("id", [...allowedProductIds]);
      const { data: allowedSectors } = await admin
        .from("sectors")
        .select("id, name")
        .in("id", [...new Set((allowedProducts ?? []).map((p) => p.sector_id as string))]);
      const sectorName = new Map((allowedSectors ?? []).map((x) => [x.id as string, x.name as string]));
      for (const p of allowedProducts ?? []) {
        if (!sectorShownToStore(store.name as string, sectorName.get(p.sector_id as string) ?? "Outros")) blockedProductIds.add(p.id as string);
      }
    }
  }

  const submissionId = randomUUID();
  const rows: {
    store_id: string;
    product_id: string;
    quantity_reported: number;
    submission_id: string;
    delivery_date: string | null;
  }[] = [];

  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("qty_")) continue;
    const productId = key.slice(4);
    if (!allowedProductIds.has(productId) || blockedProductIds.has(productId)) continue;

    const parsed = stockReportRowSchema.safeParse({ product_id: productId, quantity_reported: value });
    if (!parsed.success) continue;

    rows.push({
      store_id: store.id,
      product_id: parsed.data.product_id,
      quantity_reported: parsed.data.quantity_reported,
      submission_id: submissionId,
      delivery_date: cycle?.deliveryDate ?? null,
    });
  }

  if (rows.length === 0) {
    return { error: "Informe ao menos uma quantidade." };
  }

  // pacote não vem em pedaços: quantidade quebrada em item de pct não é aceita (o formulário já barra, isto protege o envio)
  const { data: sentProducts } = await admin
    .from("products")
    .select("id, name, unit, order_unit, sector_id")
    .in("id", rows.map((r) => r.product_id));
  const fractionalPacks = rows
    .map((row) => ({ row, product: (sentProducts ?? []).find((p) => p.id === row.product_id) }))
    .filter(
      ({ row, product }) =>
        product &&
        isWholeUnit(orderUnitOf({ unit: product.unit as string, order_unit: product.order_unit as string | null })) &&
        !Number.isInteger(row.quantity_reported)
    )
    .map(({ product }) => product!.name as string);
  if (fractionalPacks.length > 0) {
    return { error: `Pacote só pode ser número inteiro (1, 2, 3...). Corrija: ${fractionalPacks.join(", ")}.` };
  }

  const { data: inserted, error } = await admin.from("store_stock_reports").insert(rows).select("id");

  if (error) {
    return { error: "Não foi possível enviar o relato. Tente novamente." };
  }

  // late and no order generated for that delivery: wait for the admin's approval
  await flagLateWithoutOrder((inserted ?? []).map((r) => r.id as string));

  revalidatePath(`/relatar-estoque/${token}`);

  const products = sentProducts;
  const sectorIds = [...new Set((products ?? []).map((p) => p.sector_id as string))];
  const { data: sectors } = await admin.from("sectors").select("id, name").in("id", sectorIds);
  const sectorNameById = new Map((sectors ?? []).map((s) => [s.id as string, s.name as string]));
  const productById = new Map((products ?? []).map((p) => [p.id as string, p]));

  const itemsBySector = new Map<string, SentReport["groups"][number]["items"]>();
  for (const row of rows) {
    const product = productById.get(row.product_id);
    if (!product) continue;
    const sectorName = sectorNameById.get(product.sector_id as string) ?? "Outros";
    const list = itemsBySector.get(sectorName) ?? [];
    list.push({ name: product.name as string, unit: orderUnitOf({ unit: product.unit as string, order_unit: product.order_unit as string | null }), quantity: row.quantity_reported });
    itemsBySector.set(sectorName, list);
  }
  const groups = [...itemsBySector.entries()]
    .map(([sectorName, items]) => ({ sectorName, items: items.sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => compareSectorNames(a.sectorName, b.sectorName));

  return { success: true, report: { storeName: store.name as string, sentAt: new Date().toISOString(), groups } };
}
