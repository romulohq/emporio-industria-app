"use server";

import { revalidatePath } from "next/cache";
import { requireMenuAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { saveFormulationSchema } from "@/lib/validations/formulation";

export type FormulationResult = { error?: string; ok?: boolean };

const NO_ACCESS = "Não foi possível salvar. Verifique se você tem permissão para editar fichas e formulações.";

/** Cria ou atualiza uma formulação com todas as suas linhas. */
export async function saveFormulation(input: unknown): Promise<FormulationResult> {
  const { userId } = await requireMenuAccess("produtos");
  const parsed = saveFormulationSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { id, items, ...fields } = parsed.data;
  const supabase = await createClient();

  let formulationId = id;
  if (id) {
    const { data, error } = await supabase
      .from("formulations")
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error) return { error: error.code === "23505" ? "Já existe uma formulação com esse nome." : NO_ACCESS };
    if (!data || data.length === 0) return { error: NO_ACCESS };
  } else {
    const { data, error } = await supabase.from("formulations").insert({ ...fields, created_by: userId }).select("id").single();
    if (error || !data) return { error: error?.code === "23505" ? "Já existe uma formulação com esse nome." : NO_ACCESS };
    formulationId = data.id as string;
  }

  // as linhas novas entram primeiro e só depois saem as antigas: se algo falhar, nada se perde
  const { data: old } = await supabase.from("formulation_items").select("id").eq("formulation_id", formulationId as string);
  const { error: itemsError } = await supabase
    .from("formulation_items")
    .insert(items.map((it, position) => ({ ...it, position, formulation_id: formulationId as string })));
  if (itemsError) return { error: "Não foi possível salvar as linhas da formulação." };
  const oldIds = (old ?? []).map((o) => o.id as string);
  if (oldIds.length > 0) await supabase.from("formulation_items").delete().in("id", oldIds);

  revalidatePath("/produtos/formulacoes");
  return { ok: true };
}

export async function deleteFormulation(id: string): Promise<FormulationResult> {
  await requireMenuAccess("produtos");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Formulação inválida." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("formulations").delete().eq("id", id).select("id");
  if (error || !data || data.length === 0) return { error: NO_ACCESS };
  revalidatePath("/produtos/formulacoes");
  return { ok: true };
}
