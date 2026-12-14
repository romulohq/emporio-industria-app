"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/get-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { productSchema } from "@/lib/validations/product";
import { z } from "zod";

export type FormState = { error?: string } | undefined;

type OtherKind = "subproduct" | "raw_material";

const otherKindSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome"),
  unit: z.string().trim().min(1, "Informe a unidade").default("und"),
  sku: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null)),
});

/** "NOME" -> "SP NOME" (or "MP NOME"); a name that already starts with the prefix is left alone. */
function withPrefix(name: string, kind: OtherKind): string {
  const prefix = kind === "subproduct" ? "SP" : "MP";
  const trimmed = name.trim();
  return new RegExp(`^${prefix}\\s`, "i").test(trimmed) ? trimmed : `${prefix} ${trimmed}`;
}

function otherKindFields(formData: FormData) {
  return otherKindSchema.safeParse({
    name: formData.get("name"),
    unit: formData.get("unit"),
    sku: formData.get("sku") || undefined,
  });
}

/** Registers a subproduct or raw material (instead of a product); returns its id. */
async function createOtherKind(
  supabase: Awaited<ReturnType<typeof createClient>>,
  kind: OtherKind,
  fields: z.infer<typeof otherKindSchema>,
  userId: string
): Promise<{ id?: string; error?: string }> {
  const name = withPrefix(fields.name, kind);
  if (kind === "subproduct") {
    const { data, error } = await supabase
      .from("subproducts")
      .insert({ name, unit: fields.unit, created_by: userId })
      .select("id")
      .single();
    if (error || !data) {
      return { error: error?.code === "23505" ? `Já existe um subproduto chamado "${name}".` : "Não foi possível cadastrar o subproduto." };
    }
    return { id: data.id as string };
  }
  const { data, error } = await supabase
    .from("raw_materials")
    .insert({ name, unit: fields.unit, code: fields.sku, created_by: userId })
    .select("id")
    .single();
  if (error || !data) {
    return { error: error?.code === "23505" ? `Já existe uma matéria-prima chamada "${name}".` : "Não foi possível cadastrar a matéria-prima." };
  }
  return { id: data.id as string };
}

function revalidateProductAreas() {
  for (const path of [
    "/produtos",
    "/produtos/subprodutos",
    "/produtos/materias-primas",
    "/produtos/fichas",
    "/estoque",
  ]) {
    revalidatePath(path);
  }
}

export async function createProduct(_prevState: FormState, formData: FormData): Promise<FormState> {
  const { userId } = await requireUser();

  const kind = String(formData.get("kind") ?? "product");
  if (kind === "subproduct" || kind === "raw_material") {
    const fields = otherKindFields(formData);
    if (!fields.success) return { error: fields.error.issues[0]?.message ?? "Dados inválidos" };
    const created = await createOtherKind(await createClient(), kind, fields.data, userId);
    if (created.error) return { error: created.error };
    revalidateProductAreas();
    redirect(kind === "subproduct" ? "/produtos/subprodutos" : "/produtos/materias-primas");
  }

  const parsed = productSchema.safeParse({
    sector_id: formData.get("sector_id"),
    name: formData.get("name"),
    sku: formData.get("sku"),
    unit: formData.get("unit"),
    min_quantity: formData.get("min_quantity"),
    units_per_box: formData.get("units_per_box") || undefined,
    order_unit: formData.get("order_unit") ?? undefined,
    pack_quantity: formData.get("pack_quantity"),
    cost_price: formData.get("cost_price"),
    factory_unit_id: formData.get("factory_unit_id"),
    current_quantity: formData.get("current_quantity"),
    production_group: formData.get("production_group"),
    cook_chill: formData.get("cook_chill") === "on",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("products").insert({
    ...parsed.data,
    current_quantity: parsed.data.current_quantity ?? 0,
    created_by: userId,
  });

  if (error) {
    return { error: "Não foi possível criar o produto. Verifique se você tem acesso a este setor." };
  }

  revalidatePath("/produtos");
  redirect("/produtos");
}

/**
 * Reclassifies a product registered by mistake as a subproduct or raw material. The product leaves
 * the products list (it is kept, inactive and marked as converted, so counts and orders keep their
 * history), its technical sheet goes with it when it becomes a subproduct, and the stores stop
 * being asked for it.
 */
async function convertProduct(id: string, kind: OtherKind, formData: FormData, userId: string): Promise<FormState> {
  const fields = otherKindFields(formData);
  if (!fields.success) return { error: fields.error.issues[0]?.message ?? "Dados inválidos" };

  const supabase = await createClient();
  const { data: product } = await supabase.from("products").select("id, converted_to").eq("id", id).maybeSingle();
  if (!product) return { error: "Produto não encontrado." };
  if (product.converted_to) return { error: "Este item já foi convertido." };

  const { data: recipe } = await supabase.from("recipes").select("id").eq("product_id", id).maybeSingle();
  if (kind === "raw_material" && recipe) {
    const { count } = await supabase
      .from("recipe_items")
      .select("id", { count: "exact", head: true })
      .eq("recipe_id", recipe.id);
    if (count) {
      return { error: "Este item tem ficha técnica com ingredientes. Remova a ficha antes de transformá-lo em matéria-prima." };
    }
  }

  const created = await createOtherKind(supabase, kind, fields.data, userId);
  if (created.error || !created.id) return { error: created.error ?? "Não foi possível converter." };

  if (recipe) {
    const { error: recipeError } =
      kind === "subproduct"
        ? await supabase.from("recipes").update({ product_id: null, subproduct_id: created.id }).eq("id", recipe.id)
        : await supabase.from("recipes").delete().eq("id", recipe.id);
    if (recipeError) return { error: "Não foi possível mover a ficha técnica. Nada foi convertido." };
  }

  const { error } = await supabase
    .from("products")
    .update({ active: false, converted_to: kind, converted_id: created.id })
    .eq("id", id);
  if (error) return { error: "Não foi possível concluir a conversão. Verifique se você tem acesso ao setor." };

  // the stores' form and the automatic orders read these minimums: it must not be asked for any more
  await createAdminClient().from("store_product_mins").delete().eq("product_id", id);

  revalidateProductAreas();
  redirect(kind === "subproduct" ? "/produtos/subprodutos" : "/produtos/materias-primas");
}

export async function updateProduct(_prevState: FormState, formData: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const id = String(formData.get("id"));

  const kind = String(formData.get("kind") ?? "product");
  if (kind === "subproduct" || kind === "raw_material") return convertProduct(id, kind, formData, userId);

  const parsed = productSchema.safeParse({
    sector_id: formData.get("sector_id"),
    name: formData.get("name"),
    sku: formData.get("sku"),
    unit: formData.get("unit"),
    min_quantity: formData.get("min_quantity"),
    units_per_box: formData.get("units_per_box") || undefined,
    order_unit: formData.get("order_unit") ?? undefined,
    pack_quantity: formData.get("pack_quantity"),
    cost_price: formData.get("cost_price"),
    factory_unit_id: formData.get("factory_unit_id"),
    production_group: formData.get("production_group"),
    cook_chill: formData.get("cook_chill") === "on",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  }

  const supabase = await createClient();

  // A product's responsible must belong to the product's sector. Moving the product to another
  // sector keeps the same person when the new sector has them (same name), otherwise clears it.
  const { data: current } = await supabase
    .from("products")
    .select("sector_id, responsible_id")
    .eq("id", id)
    .maybeSingle();
  const sectorChanged = !!current && current.sector_id !== parsed.data.sector_id;
  let responsibleId: string | null = current?.responsible_id ?? null;
  if (sectorChanged && responsibleId) {
    const { data: previous } = await supabase
      .from("sector_responsibles")
      .select("person_name")
      .eq("id", responsibleId)
      .maybeSingle();
    const { data: sameName } = previous
      ? await supabase
          .from("sector_responsibles")
          .select("id")
          .eq("sector_id", parsed.data.sector_id)
          .eq("person_name", previous.person_name)
          .eq("active", true)
          .limit(1)
          .maybeSingle()
      : { data: null };
    responsibleId = sameName?.id ?? null;
  }

  const { error } = await supabase
    .from("products")
    .update({
      sector_id: parsed.data.sector_id,
      responsible_id: responsibleId,
      name: parsed.data.name,
      sku: parsed.data.sku ?? null,
      unit: parsed.data.unit,
      min_quantity: parsed.data.min_quantity,
      units_per_box: parsed.data.units_per_box,
      order_unit: parsed.data.order_unit,
      pack_quantity: parsed.data.pack_quantity,
      cost_price: parsed.data.cost_price,
      factory_unit_id: parsed.data.factory_unit_id,
      production_group: parsed.data.production_group,
      cook_chill: parsed.data.cook_chill,
    })
    .eq("id", id);

  if (error) {
    return { error: "Não foi possível salvar as alterações." };
  }

  // open orders (and their store lines) follow the product to its new sector right away
  if (sectorChanged) {
    const admin = createAdminClient();
    const { data: openOrders } = await admin
      .from("production_orders")
      .select("id")
      .eq("product_id", id)
      .eq("source", "auto_route")
      .in("status", ["pending", "in_progress"]);
    const orderIds = (openOrders ?? []).map((o) => o.id as string);
    if (orderIds.length) {
      await admin.from("production_orders").update({ sector_id: parsed.data.sector_id }).in("id", orderIds);
      await admin.from("production_order_contributions").update({ sector_id: parsed.data.sector_id }).in("order_id", orderIds);
      revalidatePath("/pedidos/dia");
    }
  }

  revalidatePath("/produtos");
  redirect("/produtos");
}

export async function toggleProductActive(id: string, active: boolean) {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("products").update({ active }).eq("id", id);
  revalidatePath("/produtos");
}

const saveListEditsSchema = z
  .array(
    z.object({
      product_id: z.string().uuid(),
      // só os campos presentes são alterados
      cost_price: z.number().min(0).nullable().optional(),
      factory_unit_id: z.string().uuid().optional(),
    })
  )
  .min(1)
  .max(500);

/**
 * Salva de uma vez o que foi digitado na lista de produtos: preço de custo (vazio = sem custo) e fábrica.
 * A fábrica é só uma informação do cadastro: não muda o setor, então pedidos e ordens de produção seguem iguais.
 */
export async function saveProductListEdits(input: unknown): Promise<{ error?: string; ok?: boolean }> {
  await requireUser();
  const parsed = saveListEditsSchema.safeParse(input);
  if (!parsed.success) return { error: "Valores inválidos: o preço de custo não pode ser negativo." };

  const supabase = await createClient();
  for (const { product_id, ...fields } of parsed.data) {
    if (Object.keys(fields).length === 0) continue;
    const { data, error } = await supabase.from("products").update(fields).eq("id", product_id).select("id");
    // sem acesso ao setor, o banco não dá erro: simplesmente não altera nenhuma linha
    if (error || !data || data.length === 0) {
      return { error: "Não foi possível salvar tudo. Verifique se você tem acesso ao setor do produto." };
    }
  }

  revalidatePath("/produtos");
  return { ok: true };
}
