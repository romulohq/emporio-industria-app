"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { addDaysISO, fortalezaDateISO } from "@/lib/dates";

export type PurchaseResult = { error?: string; saved?: number; items?: number; suppliers?: number };

const patchSchema = z
  .object({
    hidden: z.boolean(),
    flagged: z.boolean(),
    supplier_id: z.string().uuid().nullable(),
    quantity: z.number().min(0).max(100_000_000).nullable(),
    unit: z.string().trim().max(12).nullable(),
    lead_days: z.number().int().min(1).max(30),
    ordered: z.boolean(),
  })
  .partial();

const saveSchema = z.object({
  material_ids: z.array(z.string().uuid()).min(1).max(400),
  patch: patchSchema,
  /** quantidade sugerida por item: só vale para quem ainda não tem quantidade (ao marcar "pedido feito") */
  quantities: z.record(z.string().uuid(), z.number().min(0).max(100_000_000)).optional(),
});

/** Salva o que mudou em um ou mais itens do Relatório de compras (oculto, marcado, fornecedor, quantidade, pedido feito). */
export async function saveDraftItems(input: unknown): Promise<PurchaseResult> {
  await requireComprasAccess("compras-materias");
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  const { material_ids: ids, patch, quantities = {} } = parsed.data;
  const supabase = await createClient();

  const { data: current, error: readError } = await supabase.from("purchase_draft_items").select("material_id, supplier_id, quantity").in("material_id", ids);
  if (readError) return { error: "Não foi possível salvar." };
  const currentQuantity = new Map((current ?? []).map((r) => [r.material_id as string, r.quantity === null ? null : Number(r.quantity)]));
  const currentSupplier = new Map((current ?? []).map((r) => [r.material_id as string, (r.supplier_id as string | null) ?? null]));

  const changes: Record<string, unknown> = { ...patch, updated_at: new Date().toISOString() };
  // trocar o fornecedor desfaz o "pedido feito": o pedido era para o outro fornecedor
  if (patch.supplier_id !== undefined && patch.ordered === undefined) {
    changes.ordered = false;
    changes.ordered_at = null;
  }
  if (patch.ordered === true) {
    const missing = ids.filter((id) => (patch.supplier_id !== undefined ? patch.supplier_id : (currentSupplier.get(id) ?? null)) === null);
    if (missing.length > 0) return { error: "Relacione o item com um fornecedor antes de marcar que o pedido foi feito." };
    changes.ordered_at = new Date().toISOString();
  }
  if (patch.ordered === false) changes.ordered_at = null;

  const { data, error } = await supabase
    .from("purchase_draft_items")
    .upsert(
      ids.map((material_id) => {
        const suggested = quantities[material_id];
        const fill = suggested !== undefined && patch.quantity === undefined && (currentQuantity.get(material_id) ?? null) === null;
        return { material_id, ...changes, ...(fill ? { quantity: suggested } : {}) };
      }),
      { onConflict: "material_id" }
    )
    .select("material_id");
  // sem permissão no Compras o banco não dá erro: simplesmente não grava nenhuma linha
  if (error || !data || data.length === 0) return { error: "Não foi possível salvar. Verifique se você tem acesso ao menu Compras." };
  return { saved: data.length };
}

/** Finaliza as compras: o que já foi pedido (com fornecedor) vira uma compra e vai para o Recebimento em tempo real. */
export async function finalizePurchases(): Promise<PurchaseResult> {
  const { userId } = await requireComprasAccess("compras-materias");
  const supabase = await createClient();

  const { data: drafts, error } = await supabase
    .from("purchase_draft_items")
    .select("material_id, supplier_id, quantity, unit, lead_days")
    .eq("ordered", true)
    .eq("hidden", false)
    .not("supplier_id", "is", null);
  if (error) return { error: "Não foi possível ler os pedidos." };
  if (!drafts || drafts.length === 0) return { error: "Nenhum item foi marcado como pedido feito ainda." };

  // um item que ainda está aguardando de uma compra anterior não entra de novo (evita o mesmo item repetido no Recebimento)
  const { data: waiting } = await supabase
    .from("purchase_items")
    .select("material_id")
    .eq("status", "aguardando")
    .in("material_id", drafts.map((d) => d.material_id as string));
  const alreadyWaiting = new Set((waiting ?? []).map((w) => w.material_id as string));
  const fresh = drafts.filter((d) => !alreadyWaiting.has(d.material_id as string));
  if (fresh.length === 0) return { error: "Esses itens já estão aguardando no Recebimento em tempo real: não foi criada uma compra repetida." };

  const materialIds = drafts.map((d) => d.material_id as string);
  const supplierIds = [...new Set(fresh.map((d) => d.supplier_id as string))];
  const [{ data: materials }, { data: suppliers }] = await Promise.all([
    supabase.from("stock_materials").select("id, name, unit, position").in("id", materialIds),
    supabase.from("suppliers").select("id, name").in("id", supplierIds),
  ]);
  const material = new Map((materials ?? []).map((m) => [m.id as string, m]));
  const supplierName = new Map((suppliers ?? []).map((s) => [s.id as string, s.name as string]));

  const purchaseDate = fortalezaDateISO();
  const { data: batch, error: batchError } = await supabase
    .from("purchase_batches")
    .insert({ purchase_date: purchaseDate, finalized_by: userId })
    .select("id")
    .single();
  if (batchError || !batch) return { error: "Não foi possível criar a compra." };

  // agrupados por fornecedor (alfabético) e, dentro de cada um, na ordem da lista de matérias-primas
  const rows = fresh
    .map((d) => ({ d, m: material.get(d.material_id as string), supplier: supplierName.get(d.supplier_id as string) ?? "Fornecedor" }))
    .filter((r) => r.m)
    .sort((a, b) => a.supplier.localeCompare(b.supplier, "pt-BR") || Number(a.m!.position) - Number(b.m!.position))
    .map((r, i) => ({
      batch_id: batch.id as string,
      material_id: r.d.material_id as string,
      name: String(r.m!.name).replace(/^MP\s+/i, ""),
      supplier_id: r.d.supplier_id as string,
      supplier_name: r.supplier,
      quantity: r.d.quantity === null ? null : Number(r.d.quantity),
      unit: (r.d.unit as string | null) ?? (r.m!.unit as string),
      position: i,
      // o dia do pedido conta como dia 1: pedido na segunda com prazo de 3 dias vale até quarta, 23:59
      // (só aparece em atraso a partir de quinta)
      expected_date: addDaysISO(purchaseDate, Number(r.d.lead_days ?? 3) - 1),
    }));
  const { error: itemsError } = await supabase.from("purchase_items").insert(rows);
  if (itemsError) {
    await supabase.from("purchase_batches").delete().eq("id", batch.id as string);
    return { error: "Não foi possível enviar os itens para o recebimento." };
  }

  // a lista de trabalho recomeça: o fornecedor continua relacionado, mas o pedido, a quantidade e a previsão saem
  await supabase
    .from("purchase_draft_items")
    .update({ ordered: false, ordered_at: null, quantity: null, expected_date: null, flagged: false, updated_at: new Date().toISOString() })
    .in("material_id", materialIds);

  revalidatePath("/compras/materias-primas/relatorio");
  revalidatePath("/compras/materias-primas/recebimento");
  return { items: rows.length, suppliers: supplierIds.length };
}
