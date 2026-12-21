"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAreaAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { OSORIO_ORDERS } from "@/lib/orders/units";
import { sectorShownToStore } from "@/lib/stores/brand";
import { sameLinkStores, type LinkStore } from "@/lib/stores/same-link";

export type SaveReportItemsResult = { error?: string; ok?: boolean; stores?: number; added?: number; removed?: number };

const schema = z.object({
  store_id: z.string().uuid(),
  /** os produtos que ficam no relato de estoque da loja (o resto sai) */
  product_ids: z.array(z.string().uuid()).max(2000),
  /** outras lojas da mesma marca e do mesmo link que recebem exatamente a mesma seleção */
  apply_to: z.array(z.string().uuid()).max(100).default([]),
});

/**
 * Define quais produtos a loja informa no relato de estoque. O que estiver marcado e ainda não tiver linha ganha estoque
 * mínimo 0 (o mínimo que já existe nunca é mexido); o que for desmarcado sai do relato e dos pedidos automáticos dela.
 */
export async function saveStoreReportItems(input: unknown): Promise<SaveReportItemsResult> {
  await requireAreaAccess("lojas");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  const { store_id, product_ids, apply_to } = parsed.data;

  const supabase = await createClient();
  const [{ data: stores }, { data: routes }] = await Promise.all([
    supabase.from("stores").select("id, name, route_id, active"),
    supabase.from("delivery_routes").select("id, unit_id"),
  ]);
  const unitOfRoute = new Map(((routes ?? []) as { id: string; unit_id: string }[]).map((r) => [r.id, r.unit_id]));
  const linkStores: LinkStore[] = ((stores ?? []) as { id: string; name: string; route_id: string; active: boolean }[]).map((s) => ({
    id: s.id,
    name: s.name,
    unitId: unitOfRoute.get(s.route_id) ?? null,
    active: s.active,
  }));
  const origin = linkStores.find((s) => s.id === store_id);
  if (!origin || !origin.unitId) return { error: "Loja não encontrada." };

  const allowedOthers = new Set(sameLinkStores(origin, linkStores).map((s) => s.id));
  if (apply_to.some((id) => !allowedOthers.has(id))) return { error: "Só dá para repetir em lojas da mesma marca e do mesmo link de relato." };
  const targets = [origin, ...apply_to.map((id) => linkStores.find((s) => s.id === id)!)];

  // os produtos têm de ser ativos e da unidade da loja
  const { data: sectors } = await supabase.from("sectors").select("id, name").eq("unit_id", origin.unitId);
  const sectorName = new Map(((sectors ?? []) as { id: string; name: string }[]).map((s) => [s.id, s.name]));
  const { data: products } = sectorName.size
    ? await supabase.from("products").select("id, sector_id").in("sector_id", [...sectorName.keys()]).eq("active", true)
    : { data: [] as { id: string; sector_id: string }[] };
  const unitProducts = (products ?? []) as { id: string; sector_id: string }[];
  const validIds = new Set(unitProducts.map((p) => p.id));
  if (product_ids.some((id) => !validIds.has(id))) return { error: "Há produto que não é desta unidade ou está inativo." };

  const { data: unit } = await supabase.from("production_units").select("slug").eq("id", origin.unitId).maybeSingle();
  const isOsorio = unit?.slug === OSORIO_ORDERS.unitSlug;
  const picked = new Set(product_ids);

  let added = 0;
  let removed = 0;
  for (const store of targets) {
    // Osório: o Empório Café não relata pães, então esse setor nunca entra nelas
    const scope = unitProducts.filter((p) => !isOsorio || sectorShownToStore(store.name, sectorName.get(p.sector_id) ?? ""));
    const scopeIds = scope.map((p) => p.id);
    const { data: current } = await supabase.from("store_product_mins").select("product_id").eq("store_id", store.id).in("product_id", scopeIds);
    const has = new Set(((current ?? []) as { product_id: string }[]).map((r) => r.product_id));

    const toAdd = scopeIds.filter((id) => picked.has(id) && !has.has(id));
    const toRemove = scopeIds.filter((id) => !picked.has(id) && has.has(id));
    if (toAdd.length > 0) {
      const { error } = await supabase
        .from("store_product_mins")
        .upsert(toAdd.map((product_id) => ({ store_id: store.id, product_id, min_quantity: 0 })), { onConflict: "store_id,product_id", ignoreDuplicates: true });
      if (error) return { error: "Não foi possível salvar. Verifique se você tem permissão." };
    }
    if (toRemove.length > 0) {
      const { error } = await supabase.from("store_product_mins").delete().eq("store_id", store.id).in("product_id", toRemove);
      if (error) return { error: "Não foi possível salvar. Verifique se você tem permissão." };
    }
    added += toAdd.length;
    removed += toRemove.length;
    revalidatePath(`/admin/lojas/${store.id}/estoque-minimo`);
    revalidatePath(`/admin/lojas/${store.id}/itens-do-relato`);
  }
  return { ok: true, stores: targets.length, added, removed };
}
