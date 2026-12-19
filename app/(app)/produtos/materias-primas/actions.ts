"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/get-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { allowedCompras } from "@/lib/nav/menu";
import { createClient } from "@/lib/supabase/server";
import { createRawMaterialSchema, updateRawMaterialSchema } from "@/lib/validations/recipe";

export type RawMaterialResult = {
  error?: string;
  ok?: boolean;
  created?: { id: string; name: string; unit: string };
  /** a matéria-prima também entrou na lista de contagem e compras da Osório */
  osorioGroup?: string;
};

const NO_ACCESS = "Não foi possível salvar. Verifique se você tem permissão para editar matérias-primas.";

function refresh() {
  for (const path of ["/produtos/materias-primas", "/produtos/fichas", "/produtos/subprodutos"]) revalidatePath(path);
}

export async function createRawMaterial(input: unknown): Promise<RawMaterialResult> {
  const { userId, profile } = await requireUser();
  const parsed = createRawMaterialSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { osorio, ...fields } = parsed.data;

  // entrar na lista da Osório (Compras › Matérias-primas) exige acesso a essa parte do Compras; confere tudo antes de cadastrar
  let admin: ReturnType<typeof createAdminClient> | null = null;
  if (osorio) {
    if (fields.category !== "geral") return { error: "Só matérias-primas da categoria Geral entram na lista de compras da Osório." };
    if (!allowedCompras(profile.menu_access, profile.is_admin).includes("compras-materias")) {
      return { error: "Você não tem acesso à lista de matérias-primas do Compras para incluir este item nela." };
    }
    admin = createAdminClient();
    const { data: groups } = await admin.from("stock_materials").select("group_name");
    if (!((groups ?? []) as { group_name: string }[]).some((g) => g.group_name === osorio.group)) return { error: "Setor da lista inválido." };
    const { data: sameName } = await admin.from("stock_materials").select("id").ilike("name", fields.name.trim()).limit(1);
    if (sameName && sameName.length > 0) return { error: "Já existe um item com esse nome na lista de compras da Osório." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("raw_materials")
    .insert({ ...fields, created_by: userId })
    .select("id, name, unit")
    .single();
  if (error) return { error: error.code === "23505" ? "Já existe uma matéria-prima com esse nome." : NO_ACCESS };

  if (osorio && admin) {
    // entra no fim da lista; os itens do mesmo setor aparecem juntos, na ordem da posição
    const { data: last } = await admin.from("stock_materials").select("position").order("position", { ascending: false }).limit(1).maybeSingle();
    const { error: stockError } = await admin.from("stock_materials").insert({
      name: data.name,
      group_name: osorio.group,
      unit: data.unit,
      min_quantity: osorio.min_quantity,
      position: Number(last?.position ?? 0) + 1,
      active: true,
      raw_material_id: data.id,
    });
    if (stockError) {
      // não deixa a matéria-prima pela metade: desfaz o cadastro para tentar de novo
      await supabase.from("raw_materials").delete().eq("id", data.id);
      return { error: "Não foi possível incluir na lista da Osório. Nada foi cadastrado; tente de novo." };
    }
    revalidatePath("/compras/materias-primas");
    revalidatePath("/compras/materias-primas/relatorio");
  }
  refresh();
  return { ok: true, created: data, osorioGroup: osorio?.group };
}

export async function updateRawMaterial(input: unknown): Promise<RawMaterialResult> {
  await requireUser();
  const parsed = updateRawMaterialSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { id, ...fields } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.from("raw_materials").update(fields).eq("id", id);
  if (error) return { error: error.code === "23505" ? "Já existe uma matéria-prima com esse nome." : NO_ACCESS };
  refresh();
  return { ok: true };
}

/** Deletes a raw material that is not used in any technical sheet. */
export async function deleteRawMaterial(id: string): Promise<RawMaterialResult> {
  await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Matéria-prima inválida." };

  const supabase = await createClient();
  const { error } = await supabase.from("raw_materials").delete().eq("id", id);
  if (error) {
    return {
      error:
        error.code === "23503"
          ? "Esta matéria-prima é usada em fichas técnicas. Tire-a das fichas antes de excluir."
          : NO_ACCESS,
    };
  }
  refresh();
  return { ok: true };
}
