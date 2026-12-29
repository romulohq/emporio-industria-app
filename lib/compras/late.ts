import type { createClient } from "@/lib/supabase/server";
import { daysLate, dueDate } from "@/lib/compras/purchases";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type LateItem = {
  id: string;
  name: string;
  supplierName: string;
  quantity: number | null;
  unit: string | null;
  purchaseDate: string;
  dueDate: string;
  daysLate: number;
  note: string | null;
  /** de um pedido anterior: dá para cancelar ou refazer ali mesmo */
  previousCycle: boolean;
};

/** O que ainda está aguardando e já passou da data prevista (inclusive a data nova de quem escolheu continuar aguardando). */
export async function loadLateItems(supabase: Supabase, today: string): Promise<LateItem[]> {
  const { data: rows } = await supabase
    .from("purchase_items")
    .select("id, batch_id, name, supplier_name, quantity, unit, expected_date, note")
    .eq("status", "aguardando")
    .or(`expected_date.lt.${today},expected_date.is.null`)
    .limit(1000);
  if (!rows || rows.length === 0) return [];
  const [{ data: batches }, { data: cycle }] = await Promise.all([
    supabase.from("purchase_batches").select("id, purchase_date, finalized_at").in("id", [...new Set(rows.map((r) => r.batch_id as string))]),
    supabase.from("purchase_cycles").select("started_at, legacy").order("started_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const batchOf = new Map((batches ?? []).map((b) => [b.id as string, b]));
  return rows
    .flatMap((r) => {
      const batch = batchOf.get(r.batch_id as string);
      if (!batch) return [];
      const source = { status: "aguardando" as const, expectedDate: (r.expected_date as string | null) ?? null, purchaseDate: batch.purchase_date as string };
      const late = daysLate(source, today);
      if (late === 0) return [];
      return [
        {
          id: r.id as string,
          name: r.name as string,
          supplierName: r.supplier_name as string,
          quantity: r.quantity === null ? null : Number(r.quantity),
          unit: (r.unit as string | null) ?? null,
          purchaseDate: source.purchaseDate,
          dueDate: dueDate(source),
          daysLate: late,
          note: (r.note as string | null) ?? null,
          previousCycle: !!cycle && !cycle.legacy && new Date(batch.finalized_at as string) < new Date(cycle.started_at as string),
        },
      ];
    })
    .sort((a, b) => b.daysLate - a.daysLate || a.supplierName.localeCompare(b.supplierName, "pt-BR") || a.name.localeCompare(b.name, "pt-BR"));
}
