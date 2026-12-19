"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";

/** Passa a usar o prazo sugerido (média real de entrega) como prazo padrão do fornecedor. */
export async function setSupplierLeadDays(supplierId: string, days: number): Promise<{ error?: string }> {
  await requireComprasAccess("compras-materias");
  const parsed = z.object({ id: z.string().uuid(), days: z.number().int().min(1).max(30) }).safeParse({ id: supplierId, days });
  if (!parsed.success) return { error: "Dados inválidos." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("suppliers").update({ default_lead_days: parsed.data.days }).eq("id", parsed.data.id).select("id");
  if (error || !data || data.length === 0) return { error: "Não foi possível salvar. Verifique se você tem acesso ao menu Compras." };
  revalidatePath("/compras/materias-primas/desempenho");
  revalidatePath("/compras/materias-primas/fornecedores");
  return {};
}
