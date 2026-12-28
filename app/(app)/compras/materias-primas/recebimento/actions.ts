"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { canEditPurchaseQuantity } from "@/lib/compras/quantity-editors";
import type { PurchaseItem } from "@/lib/types/database.types";

export type ReceivingResult = { error?: string; saved?: number };

const statusSchema = z.enum(["aguardando", "recebido", "faltou"]);

const itemSchema = z.object({
  id: z.string().uuid(),
  status: statusSchema.optional(),
  /** altera a quantidade do pedido (o banco guarda o pedido original) */
  quantity: z.number().min(0).max(100_000_000).optional(),
  received_quantity: z.number().min(0).max(100_000_000).nullable().optional(),
  expected_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  note: z.string().trim().max(300).nullable().optional(),
});

/** Atualiza um item do recebimento: situação (aguardando / recebido / faltou), quantidade recebida, previsão, observação e quantidade do pedido. */
export async function updateReceivingItem(input: unknown): Promise<ReceivingResult> {
  const { userId } = await requireComprasAccess("compras-materias");
  const parsed = itemSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  const { id, status, quantity, received_quantity, expected_date, note } = parsed.data;
  if (quantity !== undefined && !(await canEditPurchaseQuantity(userId))) return { error: "Você não tem permissão para alterar a quantidade do pedido." };

  const changes: Partial<PurchaseItem> = { updated_at: new Date().toISOString() };
  if (quantity !== undefined) changes.quantity = quantity;
  if (received_quantity !== undefined) changes.received_quantity = received_quantity;
  if (expected_date !== undefined) changes.expected_date = expected_date;
  if (note !== undefined) changes.note = note ? note : null;
  if (status) {
    changes.status = status;
    changes.received_at = status === "aguardando" ? null : new Date().toISOString();
    changes.received_by = status === "aguardando" ? null : userId;
    if (status !== "recebido" && received_quantity === undefined) changes.received_quantity = null;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("purchase_items").update(changes).eq("id", id).select("id");
  if (error || !data || data.length === 0) return { error: "Não foi possível salvar. Verifique se você tem acesso ao menu Compras." };
  revalidatePath("/compras/materias-primas/recebimento");
  if (quantity !== undefined) {
    revalidatePath("/compras/materias-primas/relatorio");
    revalidatePath("/compras/materias-primas/historico");
  }
  return { saved: 1 };
}

const bulkSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(400), status: statusSchema });

/** Muda a situação de vários itens de uma vez (ex.: tudo o que o fornecedor entregou). */
export async function setReceivingStatus(input: unknown): Promise<ReceivingResult> {
  const { userId } = await requireComprasAccess("compras-materias");
  const parsed = bulkSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  const { ids, status } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchase_items")
    .update({
      status,
      received_at: status === "aguardando" ? null : new Date().toISOString(),
      received_by: status === "aguardando" ? null : userId,
      updated_at: new Date().toISOString(),
    })
    .in("id", ids)
    .select("id");
  if (error || !data || data.length === 0) return { error: "Não foi possível salvar. Verifique se você tem acesso ao menu Compras." };
  revalidatePath("/compras/materias-primas/recebimento");
  return { saved: data.length };
}
