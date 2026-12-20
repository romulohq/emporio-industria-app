import type { createClient } from "@/lib/supabase/server";
import { fortalezaDateISO } from "@/lib/dates";
import type { PurchaseStatus } from "@/lib/types/database.types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type OrderItem = {
  id: string;
  materialId: string | null;
  name: string;
  supplierId: string | null;
  supplierName: string;
  quantity: number | null;
  unit: string | null;
  status: PurchaseStatus;
};

/** Primeiro nome de quem iniciou a compra (para o aviso "Fulano está em processo de compras"). */
export function firstName(full: string | null | undefined, email?: string | null): string {
  const name = (full ?? "").trim() || (email ?? "").split("@")[0] || "Alguém";
  const first = name.split(/\s+/)[0];
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/**
 * O pedido atual: as compras finalizadas desde o início do ciclo mais recente (sem ciclo, as de hoje).
 * É o que dá para editar depois de "Finalizar compras".
 */
export async function loadCurrentOrder(supabase: Supabase): Promise<{ batchIds: string[]; latestBatchId: string | null; items: OrderItem[] }> {
  const { data: cycle } = await supabase.from("purchase_cycles").select("started_at").order("started_at", { ascending: false }).limit(1).maybeSingle();
  const query = supabase.from("purchase_batches").select("id, finalized_at").order("finalized_at", { ascending: false });
  const { data: batches } = cycle ? await query.gte("finalized_at", cycle.started_at as string) : await query.eq("purchase_date", fortalezaDateISO());
  const batchIds = (batches ?? []).map((b) => b.id as string);
  if (batchIds.length === 0) return { batchIds: [], latestBatchId: null, items: [] };
  const { data: rows } = await supabase.from("purchase_items").select("id, material_id, name, supplier_id, supplier_name, quantity, unit, status, position").in("batch_id", batchIds).order("supplier_name").order("position");
  const items: OrderItem[] = (rows ?? []).map((r) => ({
    id: r.id as string,
    materialId: (r.material_id as string | null) ?? null,
    name: r.name as string,
    supplierId: (r.supplier_id as string | null) ?? null,
    supplierName: r.supplier_name as string,
    quantity: r.quantity === null ? null : Number(r.quantity),
    unit: (r.unit as string | null) ?? null,
    status: r.status as PurchaseStatus,
  }));
  return { batchIds, latestBatchId: batchIds[0] ?? null, items };
}

/** A compra em andamento (estoque travado), se houver. */
export async function loadPurchaseLock(supabase: Pick<Supabase, "from">): Promise<{ byName: string; startedAt: string } | null> {
  const { data } = await supabase
    .from("purchase_cycles")
    .select("started_at, started_by_name")
    .is("finished_at", null)
    .eq("legacy", false)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  return { byName: (data.started_by_name as string | null) ?? "Alguém", startedAt: data.started_at as string };
}
