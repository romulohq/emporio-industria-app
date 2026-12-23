import { AlertTriangle, ArrowUpDown, ChevronRight } from "lucide-react";
import { requireMenuAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { formatBrDate, weekdayOfISODate } from "@/lib/dates";
import { WEEKDAY_LABELS, formatDateTime } from "@/lib/format/labels";
import { firstName } from "@/lib/compras/order";
import { groupBySupplier, receivedDifference, STATUS_LABEL } from "@/lib/compras/purchases";
import { DeleteBatchButton } from "@/components/compras/delete-batch-button";
import type { PurchaseBatch, PurchaseItem, PurchaseStatus } from "@/lib/types/database.types";

const MAX_BATCHES = 40;
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
const dayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const STATUS_STYLE: Record<PurchaseStatus, string> = {
  aguardando: "bg-neutral-100 text-neutral-600",
  recebido: "bg-green-50 text-green-700",
  faltou: "bg-red-50 text-red-700",
};

/** Histórico de pedidos: cada compra finalizada, com o que foi pedido e como cada item foi recebido. */
export default async function HistoricoPedidosPage() {
  await requireMenuAccess("compras");
  const supabase = await createClient();

  const { data: batchRows } = await supabase
    .from("purchase_batches")
    .select("*")
    .order("finalized_at", { ascending: false })
    .limit(MAX_BATCHES);
  const batches = (batchRows ?? []) as PurchaseBatch[];

  // o limite de linhas por consulta é de 1000: busca os itens em blocos de compras
  const chunks: string[][] = [];
  for (let i = 0; i < batches.length; i += 8) chunks.push(batches.slice(i, i + 8).map((b) => b.id));
  const itemChunks = await Promise.all(chunks.map((ids) => supabase.from("purchase_items").select("*").in("batch_id", ids).order("position")));
  const items = itemChunks.flatMap((c) => (c.data ?? []) as PurchaseItem[]);
  const itemsByBatch = new Map<string, PurchaseItem[]>();
  for (const it of items) itemsByBatch.set(it.batch_id, [...(itemsByBatch.get(it.batch_id) ?? []), it]);

  const userIds = [...new Set(batches.map((b) => b.finalized_by).filter((v): v is string => !!v))];
  const { data: people } = userIds.length > 0 ? await supabase.from("profiles").select("id, full_name, email").in("id", userIds) : { data: [] };
  const nameOf = new Map((people ?? []).map((p) => [p.id as string, firstName(p.full_name as string | null, p.email as string | null)]));

  return (
    <div className="space-y-3">
      <p className="text-sm text-neutral-500">Compras já finalizadas, da mais recente para a mais antiga. Abra uma para ver todos os itens e como foram recebidos.</p>
      {batches.length === 0 && <p className="text-sm text-neutral-500">Nenhuma compra finalizada ainda.</p>}

      {batches.map((batch) => {
        const list = itemsByBatch.get(batch.id) ?? [];
        const received = list.filter((i) => i.status === "recebido").length;
        const missed = list.filter((i) => i.status === "faltou").length;
        const waiting = list.filter((i) => i.status === "aguardando").length;
        const groups = groupBySupplier(list.map((i) => ({ ...i, supplierId: i.supplier_id, supplierName: i.supplier_name })));
        const [, month, dayNumber] = batch.purchase_date.split("-");
        const by = batch.finalized_by ? nameOf.get(batch.finalized_by) : null;
        return (
          <details key={batch.id} className="group overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm transition-shadow open:shadow-md">
            <summary className="flex cursor-pointer list-none items-center gap-4 px-4 py-3.5 hover:bg-neutral-50/70 [&::-webkit-details-marker]:hidden">
              <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-neutral-100 leading-none text-neutral-700 group-open:bg-neutral-800 group-open:text-white">
                <span className="text-xl font-bold">{dayNumber}</span>
                <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider opacity-70">{MONTHS[Number(month) - 1]}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-neutral-900">
                  Compra de {WEEKDAY_LABELS[weekdayOfISODate(batch.purchase_date)]}, {formatBrDate(batch.purchase_date)}
                </span>
                <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600">
                    {list.length} {list.length === 1 ? "item" : "itens"}
                  </span>
                  <span className="rounded-full bg-green-50 px-2 py-0.5 font-medium text-green-700">{received} recebidos</span>
                  {waiting > 0 && <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600">{waiting} aguardando</span>}
                  {missed > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 font-medium text-red-700">{missed} em falta</span>}
                  <span className="text-neutral-400">
                    · {groups.length} {groups.length === 1 ? "fornecedor" : "fornecedores"}
                  </span>
                </span>
              </span>
              <DeleteBatchButton
                batchId={batch.id}
                label={`compra de ${WEEKDAY_LABELS[weekdayOfISODate(batch.purchase_date)]}, ${formatBrDate(batch.purchase_date)}`}
                itemCount={list.length}
              />
              <ChevronRight className="h-5 w-5 shrink-0 text-neutral-400 transition-transform group-open:rotate-90" />
            </summary>

            <div className="space-y-3 border-t border-neutral-100 bg-neutral-50/50 p-4">
              <p className="text-xs text-neutral-500">
                Finalizada em {formatDateTime(batch.finalized_at)}
                {by ? ` por ${by}` : ""}.
              </p>
              {groups.map((g) => (
                <section key={g.supplierId ?? g.supplierName} className="rounded-xl border border-neutral-200 bg-white">
                  <h3 className="border-b border-neutral-100 px-4 py-2 text-sm font-semibold text-neutral-900">
                    {g.supplierName} <span className="text-xs font-normal text-neutral-500">· {g.items.length} {g.items.length === 1 ? "item" : "itens"}</span>
                  </h3>
                  <ul className="divide-y divide-neutral-100">
                    {g.items.map((i) => {
                      const changed = !!i.quantity_changed_at;
                      const original = i.original_quantity === null || i.original_quantity === undefined ? null : Number(i.original_quantity);
                      const diff = receivedDifference({
                        status: i.status,
                        quantity: i.quantity === null ? null : Number(i.quantity),
                        receivedQuantity: i.received_quantity === null ? null : Number(i.received_quantity),
                        quantityChanged: changed,
                        originalQuantity: original,
                      });
                      return (
                      <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-1.5 text-sm">
                        <span className="min-w-0 flex-1 basis-48 truncate font-medium text-neutral-900">{i.name}</span>
                        <span className="flex w-24 shrink-0 items-center justify-end gap-1 tabular-nums text-neutral-700">
                          {changed && (
                            <span
                              className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-amber-100 text-amber-800"
                              title={`Quantidade alterada. Pedido original: ${original !== null ? `${fmt(original)} ${i.unit ?? ""}` : "sem quantidade"}`}
                            >
                              <ArrowUpDown className="h-3 w-3" />
                            </span>
                          )}
                          {i.quantity !== null ? `${fmt(Number(i.quantity))} ${i.unit ?? ""}` : "—"}
                        </span>
                        <span className={`w-24 shrink-0 rounded-full px-2 py-px text-center text-[11px] font-semibold ${STATUS_STYLE[i.status]}`}>{STATUS_LABEL[i.status]}</span>
                        <span className="min-w-0 flex-1 basis-56 text-xs text-neutral-500">
                          {i.status === "recebido" && i.received_at
                            ? `Recebido em ${formatDateTime(i.received_at)}${i.received_quantity !== null ? ` · ${fmt(Number(i.received_quantity))} ${i.unit ?? ""}` : ""}`
                            : i.expected_date
                              ? `Previsto para ${dayLabel(i.expected_date)}`
                              : ""}
                          {i.note ? ` · ${i.note}` : ""}
                          {diff && (
                            <span className="ml-1.5 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 font-semibold text-amber-800">
                              <AlertTriangle className="h-3 w-3" />
                              veio {fmt(diff.received)} {i.unit ?? ""} (pedido original {fmt(diff.original)} {i.unit ?? ""})
                            </span>
                          )}
                        </span>
                      </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </details>
        );
      })}
      {batches.length === MAX_BATCHES && <p className="text-xs text-neutral-400">Mostrando as {MAX_BATCHES} compras mais recentes.</p>}
    </div>
  );
}
