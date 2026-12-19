"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";

export type SupplierResult = { error?: string; id?: string };

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable();

const supplierSchema = z.object({
  id: z.string().uuid().nullable(),
  name: z.string().trim().min(2, "Informe o nome do fornecedor.").max(120),
  contact: optionalText(80),
  phone: optionalText(40),
  notes: optionalText(500),
  active: z.boolean(),
  default_lead_days: z.number().int().min(1).max(30).nullable(),
  material_ids: z.array(z.string().uuid()).max(400),
});

/** Cria ou atualiza um fornecedor e troca a lista de itens que ele fornece pela enviada. */
export async function saveSupplier(input: unknown): Promise<SupplierResult> {
  await requireComprasAccess("compras-materias");
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { id, material_ids, ...fields } = parsed.data;

  const supabase = await createClient();
  let supplierId = id;
  if (supplierId) {
    const { data, error } = await supabase.from("suppliers").update(fields).eq("id", supplierId).select("id");
    if (error?.code === "23505") return { error: "Já existe um fornecedor com esse nome." };
    // sem acesso ao menu Compras o banco não dá erro: simplesmente não altera nenhuma linha
    if (error || !data || data.length === 0) return { error: "Não foi possível salvar. Verifique se você tem acesso ao menu Compras." };
  } else {
    const { data, error } = await supabase.from("suppliers").insert(fields).select("id").single();
    if (error?.code === "23505") return { error: "Já existe um fornecedor com esse nome." };
    if (error || !data) return { error: "Não foi possível cadastrar. Verifique se você tem acesso ao menu Compras." };
    supplierId = data.id as string;
  }

  // troca os vínculos: tira os que saíram e coloca os novos
  const { data: current } = await supabase.from("stock_material_suppliers").select("material_id").eq("supplier_id", supplierId);
  const have = new Set((current ?? []).map((r) => r.material_id as string));
  const want = new Set(material_ids);
  const toRemove = [...have].filter((m) => !want.has(m));
  const toAdd = [...want].filter((m) => !have.has(m));
  if (toRemove.length > 0) {
    const { error } = await supabase.from("stock_material_suppliers").delete().eq("supplier_id", supplierId).in("material_id", toRemove);
    if (error) return { error: "Os dados foram salvos, mas não foi possível atualizar os itens do fornecedor." };
  }
  if (toAdd.length > 0) {
    const { error } = await supabase.from("stock_material_suppliers").insert(toAdd.map((material_id) => ({ material_id, supplier_id: supplierId })));
    if (error) return { error: "Os dados foram salvos, mas não foi possível atualizar os itens do fornecedor." };
  }

  revalidatePath("/compras/materias-primas/fornecedores");
  return { id: supplierId as string };
}

/** Apaga o fornecedor (os itens da lista continuam; só o vínculo some). */
export async function deleteSupplier(id: string): Promise<SupplierResult> {
  await requireComprasAccess("compras-materias");
  if (!z.string().uuid().safeParse(id).success) return { error: "Fornecedor inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("suppliers").delete().eq("id", id).select("id");
  if (error || !data || data.length === 0) return { error: "Não foi possível apagar. Verifique se você tem acesso ao menu Compras." };
  revalidatePath("/compras/materias-primas/fornecedores");
  return {};
}
