import { requireUser } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { loadRawMaterials } from "@/lib/recipes/load";
import { createAdminClient } from "@/lib/supabase/admin";
import { allowedCompras } from "@/lib/nav/menu";
import { ProdutosTabs } from "@/components/products/produtos-tabs";
import { RawMaterialsManager } from "@/components/recipes/raw-materials-manager";

export default async function MateriasPrimasPage({ searchParams }: { searchParams: Promise<{ nova?: string }> }) {
  const { profile, sectors } = await requireUser();
  const { nova } = await searchParams;
  const supabase = await createClient();

  const [materials, { data: usage }] = await Promise.all([
    loadRawMaterials(supabase),
    supabase.from("recipe_items").select("raw_material_id, recipe_id").not("raw_material_id", "is", null),
  ]);

  // quem tem a parte Matérias-primas do Compras pode já incluir a matéria-prima nova na lista de contagem e compras da Osório
  const canAddToOsorio = allowedCompras(profile.menu_access, profile.is_admin).includes("compras-materias");
  const osorioGroups = canAddToOsorio ? await osorioListGroups() : [];

  // in how many sheets (recipes) each raw material appears
  const recipesByMaterial = new Map<string, Set<string>>();
  for (const row of (usage ?? []) as { raw_material_id: string; recipe_id: string }[]) {
    const set = recipesByMaterial.get(row.raw_material_id) ?? new Set<string>();
    set.add(row.recipe_id);
    recipesByMaterial.set(row.raw_material_id, set);
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-neutral-900">Produtos e fichas técnicas</h1>
      <ProdutosTabs />
      <p className="text-sm text-neutral-500">
        Cadastre aqui os insumos usados na fábrica. Eles são escolhidos como ingredientes nas fichas técnicas dos
        produtos e dos subprodutos.
      </p>

      <RawMaterialsManager
        items={materials.map((m) => ({
          id: m.id,
          name: m.name,
          unit: m.unit,
          code: m.code,
          category: m.category,
          uses: recipesByMaterial.get(m.id)?.size ?? 0,
        }))}
        canEdit={profile.is_admin || sectors.length > 0}
        osorio={canAddToOsorio && osorioGroups.length > 0 ? { groups: osorioGroups, startChecked: nova === "osorio" } : null}
      />
    </div>
  );
}

/** Os setores da lista de contagem da Osório (Estoque seco, Câmaras...), na ordem em que aparecem na lista. */
async function osorioListGroups(): Promise<string[]> {
  const { data } = await createAdminClient().from("stock_materials").select("group_name, position").eq("active", true).order("position");
  return [...new Set(((data ?? []) as { group_name: string }[]).map((g) => g.group_name))];
}
