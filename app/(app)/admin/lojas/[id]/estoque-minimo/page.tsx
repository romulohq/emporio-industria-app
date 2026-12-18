import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveStoreProductMins } from "@/app/(app)/admin/lojas/actions";
import { AddStoreProduct } from "@/components/admin/add-store-product";
import { orderUnitOf, OSORIO_ORDERS } from "@/lib/orders/units";
import { BRAND_LABEL, sectorShownToStore, storeBrandOf } from "@/lib/stores/brand";
import { sameLinkStores, type LinkStore } from "@/lib/stores/same-link";
import type { Product, Sector, Store, StoreProductMin } from "@/lib/types/database.types";

export default async function EstoqueMinimoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: store } = await supabase.from("stores").select("*").eq("id", id).single();
  if (!store) notFound();

  // the products are those of the unit the store belongs to (through its route): Rui or Osório
  const { data: route } = await supabase
    .from("delivery_routes")
    .select("unit_id")
    .eq("id", (store as Store).route_id)
    .maybeSingle();
  const { data: unit } = await supabase
    .from("production_units")
    .select("id, name, slug")
    .eq("id", (route as { unit_id: string } | null)?.unit_id ?? "")
    .maybeSingle();
  const unitName = unit?.name ?? "da unidade";

  const { data: sectors } = await supabase
    .from("sectors")
    .select("*")
    .eq("unit_id", unit?.id ?? "")
    .order("name");

  const sectorIds = ((sectors ?? []) as Sector[]).map((s) => s.id);

  const [{ data: products }, { data: mins }] = await Promise.all([
    sectorIds.length
      ? supabase.from("products").select("*").in("sector_id", sectorIds).eq("active", true).order("name")
      : Promise.resolve({ data: [] as Product[] }),
    supabase.from("store_product_mins").select("*").eq("store_id", id),
  ]);

  // Osório: a loja só pergunta os produtos marcados em "Mostrar no link de envio"; no Rui a tela segue como era
  const canHide = unit?.slug === OSORIO_ORDERS.unitSlug;
  const shownIds = new Set(((mins ?? []) as StoreProductMin[]).map((m) => m.product_id));
  // loja do Osório nova nasce com mínimo 0 em tudo: enquanto for assim, o que ela envia nunca vira pedido
  const withoutMinimums = canHide && shownIds.size > 0 && !((mins ?? []) as StoreProductMin[]).some((m) => Number(m.min_quantity) > 0);

  // produtos cadastrados na plataforma que ainda não estão no relato desta loja (sem linha de mínimo), para acrescentar
  const inLink = new Set(((mins ?? []) as StoreProductMin[]).map((m) => m.product_id));
  const sectorNameById = Object.fromEntries(((sectors ?? []) as Sector[]).map((x) => [x.id, x.name]));
  const addable = ((products ?? []) as Product[])
    .filter((p) => !inLink.has(p.id))
    .filter((p) => !canHide || sectorShownToStore((store as Store).name, sectorNameById[p.sector_id] ?? ""))
    .map((p) => ({ id: p.id, name: p.name, unit: orderUnitOf(p), sectorName: sectorNameById[p.sector_id] ?? "Outros" }));

  // outras lojas da mesma marca e do mesmo link de relato (onde o produto pode ser repetido)
  const [{ data: allStores }, { data: allRoutes }] = await Promise.all([
    supabase.from("stores").select("id, name, route_id, active"),
    supabase.from("delivery_routes").select("id, unit_id"),
  ]);
  const unitOfRoute = new Map(((allRoutes ?? []) as { id: string; unit_id: string }[]).map((r) => [r.id, r.unit_id]));
  const linkStores: LinkStore[] = ((allStores ?? []) as { id: string; name: string; route_id: string; active: boolean }[]).map((x) => ({
    id: x.id,
    name: x.name,
    unitId: unitOfRoute.get(x.route_id) ?? null,
    active: x.active,
  }));
  const sameLink = sameLinkStores(linkStores.find((x) => x.id === id) ?? { id, name: (store as Store).name, unitId: null, active: true }, linkStores);
  const { data: othersMins } =
    sameLink.length > 0 && addable.length > 0
      ? await supabase.from("store_product_mins").select("store_id, product_id").in("store_id", sameLink.map((x) => x.id)).in("product_id", addable.map((p) => p.id))
      : { data: [] as { store_id: string; product_id: string }[] };
  const hasByStore = new Map<string, string[]>();
  for (const r of (othersMins ?? []) as { store_id: string; product_id: string }[]) hasByStore.set(r.store_id, [...(hasByStore.get(r.store_id) ?? []), r.product_id]);
  const others = sameLink
    .map((x) => ({ id: x.id, name: x.name, hasProductIds: hasByStore.get(x.id) ?? [] }));

  const sectorsById = Object.fromEntries(((sectors ?? []) as Sector[]).map((s) => [s.id, s]));
  const minsByProduct = Object.fromEntries(
    ((mins ?? []) as StoreProductMin[]).map((m) => [m.product_id, m.min_quantity])
  );

  const grouped = new Map<string, Product[]>();
  for (const product of (products ?? []) as Product[]) {
    const list = grouped.get(product.sector_id) ?? [];
    list.push(product);
    grouped.set(product.sector_id, list);
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">
          Estoque mínimo — {(store as Store).name}
        </h1>
        <p className="text-sm text-neutral-500">
          Definido só pelo admin. A loja não vê esses valores no formulário de relato.
          {canHide && " Desmarque “Mostrar no link de envio” para ocultar um produto do formulário desta loja."}
        </p>
      </div>

      <AddStoreProduct
        storeId={id}
        storeName={(store as Store).name}
        brandLabel={BRAND_LABEL[storeBrandOf((store as Store).name)]}
        products={addable}
        others={others}
      />

      {withoutMinimums && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">Esta loja está com todos os mínimos em 0.</p>
          <p>Enquanto for assim, o estoque que ela envia não gera pedido e ela não entra no romaneio. Preencha os mínimos e salve.</p>
        </div>
      )}

      <form action={saveStoreProductMins} className="space-y-6">
        <input type="hidden" name="store_id" value={id} />
        {canHide && <input type="hidden" name="manage_visibility" value="1" />}

        {[...grouped.entries()].map(([sectorId, items]) => (
          <div key={sectorId} className="rounded-lg border border-neutral-200 bg-white">
            <div className="border-b border-neutral-100 px-4 py-3 font-semibold text-neutral-900">
              {sectorsById[sectorId]?.name}
            </div>
            <div className="divide-y divide-neutral-100">
              {items.map((product) => (
                <div key={product.id} className="flex items-center justify-between gap-4 px-4 py-2">
                  <span className="text-sm text-neutral-800">
                    {product.name}
                    <span className="ml-1.5 text-xs text-neutral-400">({orderUnitOf(product)})</span>
                  </span>
                  <div className="flex items-center gap-4">
                    {canHide && (
                      <label className="flex items-center gap-1.5 text-xs text-neutral-500">
                        <input
                          type="checkbox"
                          name={`show_${product.id}`}
                          defaultChecked={shownIds.has(product.id)}
                          className="h-4 w-4 accent-orange-600"
                        />
                        Mostrar no link de envio
                      </label>
                    )}
                    <Input
                      type="number"
                      step="0.001"
                      min={0}
                      name={`min_${product.id}`}
                      defaultValue={minsByProduct[product.id] ?? 0}
                      className="w-28"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}

        {grouped.size === 0 && (
          <p className="text-sm text-neutral-500">
            Nenhum produto cadastrado ainda nos setores de {unitName}.
          </p>
        )}

        <Button type="submit">Salvar estoque mínimo</Button>
      </form>
    </div>
  );
}
