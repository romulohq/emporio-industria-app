"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";

export type DeleteBatchResult = { error?: string; deleted?: number };

/**
 * Exclui uma compra do Histórico de pedidos. Os itens dela somem do Recebimento em tempo real e as devolutivas
 * registradas para esses itens também; o resto (estoque, rascunho do relatório) não é mexido.
 */
export async function deletePurchaseBatch(input: unknown): Promise<DeleteBatchResult> {
  await requireComprasAccess("compras-materias");
  const parsed = z.object({ batch_id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { error: "Compra inválida." };
  const { batch_id } = parsed.data;
  const supabase = await createClient();

  const { data: items, error: readError } = await supabase.from("purchase_items").select("id").eq("batch_id", batch_id);
  if (readError) return { error: "Não foi possível ler a compra." };
  const itemIds = (items ?? []).map((i) => i.id as string);
  if (itemIds.length > 0) {
    const { error } = await supabase.from("purchase_incidents").delete().in("item_id", itemIds);
    if (error) return { error: "Não foi possível excluir as incidências da compra." };
  }

  // os itens saem junto com a compra (exclusão em cascata)
  const { data, error } = await supabase.from("purchase_batches").delete().eq("id", batch_id).select("id");
  if (error || !data || data.length === 0) return { error: "Não foi possível excluir. Verifique se você tem acesso ao menu Compras." };

  revalidatePath("/compras/materias-primas/historico");
  revalidatePath("/compras/materias-primas/recebimento");
  revalidatePath("/compras/materias-primas/relatorio");
  return { deleted: itemIds.length };
}
