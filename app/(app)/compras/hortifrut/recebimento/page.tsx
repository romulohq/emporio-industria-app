import { redirect } from "next/navigation";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { fortalezaDateISO } from "@/lib/dates";
import { loadHortifrutiMaterials } from "@/lib/hortifruti/load";
import { HortifrutReceivingBoard, type OrderRow } from "@/components/compras/hortifrut-receiving-board";
import { ReceivingLive } from "@/components/compras/receiving-live";
import type { HortifrutiOrderItem } from "@/lib/types/database.types";

export default async function RecebimentoHortifrutPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  await requireComprasAccess("compras-hortifrut");
  const { data: dateParam } = await searchParams;
  const today = fortalezaDateISO();
  const supabase = await createClient();

  const { data: waiting } = await supabase
    .from("hortifruti_order_items")
    .select("order_date")
    .is("received_quantity", null)
    .gt("ordered_quantity", 0)
    .order("order_date", { ascending: false })
    .limit(500);
  const pendingDates = [...new Set((waiting ?? []).map((r) => r.order_date as string))];

  // a data fica sempre no endereço: a atualização automática não troca a ficha debaixo de quem está digitando
  if (!dateParam || !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) redirect(`/compras/hortifrut/recebimento?data=${pendingDates[0] ?? today}`);
  const date = dateParam;

  const [materials, { data: items }] = await Promise.all([
    loadHortifrutiMaterials(supabase),
    supabase.from("hortifruti_order_items").select("*").eq("order_date", date),
  ]);
  const itemOf = new Map(((items ?? []) as HortifrutiOrderItem[]).map((i) => [i.raw_material_id, i]));
  const rows: OrderRow[] = materials.map((m) => {
    const item = itemOf.get(m.id);
    return {
      id: m.id,
      name: m.name.replace(/^MP\s+/i, ""),
      unit: m.unit,
      ordered: item?.ordered_quantity == null ? null : Number(item.ordered_quantity),
      received: item?.received_quantity == null ? null : Number(item.received_quantity),
    };
  });

  return (
    <>
      <ReceivingLive table="hortifruti_order_items" />
      <HortifrutReceivingBoard key={date} date={date} today={today} rows={rows} pendingDates={pendingDates.filter((d) => d !== date)} />
    </>
  );
}
