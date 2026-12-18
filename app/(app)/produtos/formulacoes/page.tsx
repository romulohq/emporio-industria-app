import { requireUser } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { loadRawMaterials, loadSubproducts } from "@/lib/recipes/load";
import { ProdutosTabs } from "@/components/products/produtos-tabs";
import { FormulationsManager, type FormulationView } from "@/components/formulations/formulations-manager";
import type { Formulation, FormulationItem } from "@/lib/types/database.types";

export default async function FormulacoesPage() {
  const { profile, sectors } = await requireUser();
  const supabase = await createClient();

  const [{ data: formulations }, { data: items }, rawMaterials, subproducts] = await Promise.all([
    supabase.from("formulations").select("*").eq("active", true).order("name"),
    supabase.from("formulation_items").select("*").order("position"),
    loadRawMaterials(supabase),
    loadSubproducts(supabase),
  ]);

  const itemsOf = new Map<string, FormulationItem[]>();
  for (const it of (items ?? []) as FormulationItem[]) itemsOf.set(it.formulation_id, [...(itemsOf.get(it.formulation_id) ?? []), it]);

  const views: FormulationView[] = ((formulations ?? []) as Formulation[]).map((f) => ({
    id: f.id,
    name: f.name,
    baseUnit: f.base_unit,
    baseRawMaterialId: f.base_raw_material_id,
    notes: f.notes,
    items: (itemsOf.get(f.id) ?? []).map((i) => ({
      subproductId: i.subproduct_id,
      rawMaterialId: i.raw_material_id,
      quantity: Number(i.quantity),
      unit: i.unit,
    })),
  }));

  const activeSubproducts = subproducts.list.filter((s) => s.active);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-neutral-900">Produtos e fichas técnicas</h1>
      <ProdutosTabs />
      <p className="text-sm text-neutral-500">
        Proporções de uso: para cada tipo de carne (ou outro item base), quanto de cada marinada e tempero usar por kg ou por peça. A carne não é
        ingrediente da marinada: aqui a marinada se combina com ela para gerar o produto.
      </p>

      <FormulationsManager
        formulations={views}
        rawMaterials={rawMaterials.map((m) => ({ id: m.id, name: m.name, unit: m.unit }))}
        subproducts={activeSubproducts.map((s) => ({
          id: s.id,
          name: s.name,
          unit: s.unit,
          lines: (subproducts.recipes[s.id]?.lines ?? []).map((l) => ({ rawMaterialId: l.rawMaterialId ?? null, quantity: l.quantity, unit: l.unit })),
        }))}
        canEdit={profile.is_admin || sectors.length > 0}
      />
    </div>
  );
}
