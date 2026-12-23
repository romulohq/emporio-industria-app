"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { quantityToOrder } from "@/lib/hortifruti/demand";
import { loadHortifrutiDemand, loadLatestCounts } from "@/lib/hortifruti/load";

export type HortifrutiOrderResult = { error?: string; saved?: number };

const PATH = "/compras/hortifrut/recebimento";
const DENIED = "Não foi possível salvar. Verifique se você tem acesso ao Hortifrut.";
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const saveSchema = z.object({
  date: dateSchema,
  field: z.enum(["ordered", "received"]),
  entries: z
    .array(z.object({ raw_material_id: z.string().uuid(), quantity: z.number().min(0).max(1_000_000).nullable() }))
    .min(1)
    .max(200),
});

/** Grava o que foi pedido ou o que chegou, de um ou mais itens do pedido de um dia. */
export async function saveHortifrutiOrder(input: unknown): Promise<HortifrutiOrderResult> {
  const { userId } = await requireComprasAccess("compras-hortifrut");
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { error: "Quantidade inválida." };
  const { date, field, entries } = parsed.data;
  const now = new Date().toISOString();

  const supabase = await createClient();
  // todas as linhas com as mesmas colunas: o que não vai aqui continua como está no banco
  const { data, error } = await supabase
    .from("hortifruti_order_items")
    .upsert(
      entries.map((e) =>
        field === "ordered"
          ? { order_date: date, raw_material_id: e.raw_material_id, ordered_quantity: e.quantity, updated_at: now }
          : {
              order_date: date,
              raw_material_id: e.raw_material_id,
              received_quantity: e.quantity,
              received_at: e.quantity === null ? null : now,
              received_by: e.quantity === null ? null : userId,
              updated_at: now,
            }
      ),
      { onConflict: "order_date,raw_material_id" }
    )
    .select("raw_material_id");
  if (error || !data || data.length === 0) return { error: DENIED };

  // linha sem pedido e sem recebimento não precisa ficar guardada
  await supabase.from("hortifruti_order_items").delete().eq("order_date", date).is("ordered_quantity", null).is("received_quantity", null);
  revalidatePath(PATH);
  return { saved: data.length };
}

/** Preenche o "Pedido" com a sugestão da aba Solicitação, só nos itens que ainda não têm quantidade. */
export async function fillHortifrutiOrderFromSuggestion(date: string): Promise<HortifrutiOrderResult> {
  await requireComprasAccess("compras-hortifrut");
  if (!dateSchema.safeParse(date).success) return { error: "Data inválida." };
  const supabase = await createClient();
  const view = await loadHortifrutiDemand(supabase);
  const [latest, { data: current }] = await Promise.all([
    loadLatestCounts(supabase, view.today),
    supabase.from("hortifruti_order_items").select("raw_material_id").eq("order_date", date).not("ordered_quantity", "is", null),
  ]);
  const already = new Set((current ?? []).map((r) => r.raw_material_id as string));
  const now = new Date().toISOString();
  const rows = view.materials
    .filter((m) => m.total > 0 && !already.has(m.id))
    .map((m) => ({ order_date: date, raw_material_id: m.id, ordered_quantity: quantityToOrder(m.total, latest.get(m.id)?.quantity ?? 0), updated_at: now }))
    .filter((r) => r.ordered_quantity > 0);
  if (rows.length === 0) return { saved: 0 };

  const { error } = await supabase.from("hortifruti_order_items").upsert(rows, { onConflict: "order_date,raw_material_id" });
  if (error) return { error: DENIED };
  revalidatePath(PATH);
  return { saved: rows.length };
}
