import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { OSORIO_ORDERS } from "@/lib/orders/units";

/**
 * Loja nova do Osório já nasce com os mesmos produtos das outras lojas da unidade (o formulário de envio mostra
 * os produtos que têm mínimo cadastrado para a loja). Os mínimos começam em 0: o administrador define os valores
 * e pode ocultar o que a loja não vende. Para lojas de outras unidades não faz nada.
 */
export async function seedOsorioStoreProducts(storeId: string, routeId: string): Promise<number> {
  const admin = createAdminClient();

  const { data: unit } = await admin.from("production_units").select("id").eq("slug", OSORIO_ORDERS.unitSlug).maybeSingle();
  if (!unit) return 0;
  const { data: route } = await admin.from("delivery_routes").select("id").eq("id", routeId).eq("unit_id", unit.id).maybeSingle();
  if (!route) return 0;

  const { data: routes } = await admin.from("delivery_routes").select("id").eq("unit_id", unit.id);
  const { data: stores } = await admin
    .from("stores")
    .select("id")
    .in("route_id", (routes ?? []).map((r) => r.id as string))
    .neq("id", storeId);
  const otherStoreIds = (stores ?? []).map((s) => s.id as string);
  if (otherStoreIds.length === 0) return 0;

  // união dos produtos (ainda ativos) das outras lojas da unidade
  const productIds = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data } = await admin
      .from("store_product_mins")
      .select("product_id")
      .in("store_id", otherStoreIds)
      .order("product_id")
      .range(from, from + 999);
    for (const row of data ?? []) productIds.add(row.product_id as string);
    if (!data || data.length < 1000) break;
  }
  if (productIds.size === 0) return 0;

  const { data: active } = await admin.from("products").select("id").in("id", [...productIds]).eq("active", true);
  const rows = (active ?? []).map((p) => ({ store_id: storeId, product_id: p.id as string, min_quantity: 0 }));
  if (rows.length === 0) return 0;

  const { error } = await admin.from("store_product_mins").upsert(rows, { onConflict: "store_id,product_id", ignoreDuplicates: true });
  return error ? 0 : rows.length;
}
