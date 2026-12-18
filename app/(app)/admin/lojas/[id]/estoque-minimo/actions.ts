"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAreaAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { OSORIO_ORDERS } from "@/lib/orders/units";
import { sectorShownToStore } from "@/lib/stores/brand";
import { sameLinkStores, type LinkStore } from "@/lib/stores/same-link";

export type AddProductResult = { error?: string; ok?: boolean; added?: number; skipped?: number };

const schema = z.object({
  store_id: z.string().uuid(),
  product_id: z.string().uuid(),
  // a própria loja mais, se o administrador quiser, as outras do mesmo link e marca; cada uma com o seu mínimo
  entries: z
    .array(z.object({ store_id: z.string().uuid(), min_quantity: z.number().min(0, "O estoque mínimo não pode ser negativo.").max(1_000_000) }))
    .min(1)
    .max(100),
});

/**
 * Acrescenta um produto já cadastrado na plataforma ao relato de estoque (link) de uma loja, com o estoque mínimo dela,
 * e, se pedido, nas outras lojas da mesma marca e do mesmo link, cada uma com o mínimo escolhido. Lojas que já têm o produto
 * ficam como estão (o mínimo delas nunca é sobrescrito aqui).
 */
export async function addProductToStores(input: unknown): Promise<AddProductResult> {
  await requireAreaAccess("lojas");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { store_id, product_id, entries } = parsed.data;
  if (!entries.some((e) => e.store_id === store_id)) return { error: "A loja de origem precisa estar na lista." };
  if (new Set(entries.map((e) => e.store_id)).size !== entries.length) return { error: "Loja repetida na lista." };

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

  // só as lojas da mesma marca e do mesmo link da loja de origem
  const allowed = new Set([origin.id, ...sameLinkStores(origin, linkStores).map((s) => s.id)]);
  if (entries.some((e) => !allowed.has(e.store_id))) return { error: "Só dá para repetir em lojas da mesma marca e do mesmo link de relato." };

  // o produto precisa estar cadastrado na plataforma, ativo e ser da unidade dessas lojas
  const { data: product } = await supabase.from("products").select("id, active, sector_id").eq("id", product_id).maybeSingle();
  if (!product || !product.active) return { error: "Este produto não está cadastrado ou está inativo." };
  const { data: sector } = await supabase.from("sectors").select("name, unit_id").eq("id", product.sector_id).maybeSingle();
  if (!sector || sector.unit_id !== origin.unitId) return { error: "Este produto não é da unidade desta loja." };
  const { data: unit } = await supabase.from("production_units").select("slug").eq("id", origin.unitId).maybeSingle();
  const isOsorio = unit?.slug === OSORIO_ORDERS.unitSlug;

  const nameOf = new Map(linkStores.map((s) => [s.id, s.name]));
  // Osório: o Empório Café não relata pães, então o produto desse setor não entra nelas
  const usable = entries.filter((e) => !isOsorio || sectorShownToStore(nameOf.get(e.store_id) ?? "", sector.name));
  if (!usable.some((e) => e.store_id === store_id)) return { error: "Este produto não é vendido por esta loja (setor que ela não relata)." };

  const { data: existing } = await supabase.from("store_product_mins").select("store_id").eq("product_id", product_id).in("store_id", usable.map((e) => e.store_id));
  const has = new Set(((existing ?? []) as { store_id: string }[]).map((r) => r.store_id));
  const rows = usable.filter((e) => !has.has(e.store_id)).map((e) => ({ store_id: e.store_id, product_id, min_quantity: e.min_quantity }));
  if (rows.length > 0) {
    const { error } = await supabase.from("store_product_mins").upsert(rows, { onConflict: "store_id,product_id", ignoreDuplicates: true });
    if (error) return { error: "Não foi possível adicionar o produto. Verifique se você tem permissão." };
  }
  for (const e of usable) revalidatePath(`/admin/lojas/${e.store_id}/estoque-minimo`);
  return { ok: true, added: rows.length, skipped: entries.length - rows.length };
}
