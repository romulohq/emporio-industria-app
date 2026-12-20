import Link from "next/link";
import { CheckCircle2, ChevronRight, PackageMinus, PackageX, ShoppingBasket, Truck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { addDaysISO, fortalezaDateISO } from "@/lib/dates";
import { Card, CardContent, CardHeader, CardIcon, CardTitle } from "@/components/ui/card";
import { shouldAlertLate, zeroedMaterials } from "@/lib/compras/alerts";
import { daysLate, type ReceivingItem } from "@/lib/compras/purchases";
import { displayName } from "@/lib/compras/stock-materials";
import type { PurchaseItem } from "@/lib/types/database.types";

const LIST_SIZE = 5;
/** Quanto tempo uma falta recente continua aparecendo no painel. */
const MISSED_WINDOW_DAYS = 14;
const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
const dayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Alertas das matérias-primas no painel de entrada: o que está zerado no estoque (vai para o Relatório de compras)
 * e o que está em atraso na entrega (vai para o Recebimento em tempo real).
 */
export async function MaterialsAlertsCard() {
  const supabase = await createClient();
  const today = fortalezaDateISO();

  const [{ data: materials }, { data: counts }, { data: waiting }, { data: missedRows }] = await Promise.all([
    supabase.from("stock_materials").select("id, name, unit, position").eq("active", true).order("position"),
    // a contagem mais recente de cada item vem primeiro
    supabase.from("stock_material_counts").select("material_id, quantity, count_date").order("count_date", { ascending: false }).limit(4000),
    supabase.from("purchase_items").select("*").eq("status", "aguardando"),
    // itens do pedido que faltaram (não chegaram) nas compras das últimas semanas
    supabase
      .from("purchase_items")
      .select("id, name, supplier_name, quantity, unit, purchase_batches!inner(purchase_date)")
      .eq("status", "faltou")
      .gte("purchase_batches.purchase_date", addDaysISO(today, -MISSED_WINDOW_DAYS))
      .order("name")
      .limit(200),
  ]);
  const missed = (missedRows ?? []) as unknown as { id: string; name: string; supplier_name: string; quantity: number | null; unit: string | null }[];

  const zeroed = zeroedMaterials(
    (materials ?? []).map((m) => ({ id: m.id as string, name: displayName(m.name as string), unit: m.unit as string, position: Number(m.position) })),
    (counts ?? []).map((c) => ({ material_id: c.material_id as string, quantity: Number(c.quantity), count_date: c.count_date as string }))
  );

  const pending = (waiting ?? []) as PurchaseItem[];
  const batchIds = [...new Set(pending.map((i) => i.batch_id))];
  const { data: batchDates } = batchIds.length > 0 ? await supabase.from("purchase_batches").select("id, purchase_date").in("id", batchIds) : { data: [] };
  const dateOfBatch = new Map((batchDates ?? []).map((b) => [b.id as string, b.purchase_date as string]));
  const late = pending
    .map((i) => {
      const item: ReceivingItem = {
        id: i.id,
        name: i.name,
        supplierId: i.supplier_id,
        supplierName: i.supplier_name,
        quantity: i.quantity === null ? null : Number(i.quantity),
        unit: i.unit,
        position: Number(i.position),
        expectedDate: i.expected_date,
        purchaseDate: dateOfBatch.get(i.batch_id) ?? today,
        status: i.status,
        receivedQuantity: null,
        receivedAt: null,
        note: i.note,
      };
      return { item, days: daysLate(item, today) };
    })
    .filter((r) => shouldAlertLate(r.item, today))
    .sort((a, b) => b.days - a.days || a.item.name.localeCompare(b.item.name, "pt-BR"));

  const allClear = zeroed.length === 0 && late.length === 0 && missed.length === 0;

  return (
    <Card>
      <CardHeader className="justify-between">
        <div className="flex items-center gap-3">
          <CardIcon tone="violet">
            <ShoppingBasket className="h-[18px] w-[18px]" strokeWidth={2.25} />
          </CardIcon>
          <CardTitle>Alertas das matérias-primas</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* resumo: cartões brancos com uma faixinha reta de cor na lateral, como uma fita (verde = em dia, vermelho = acabou, laranja = atrasado) */}
        <div className="grid grid-cols-3 gap-2.5">
          <Link
            href="/compras/materias-primas/relatorio"
            className="relative rounded-xl border border-neutral-200 bg-white py-3 pl-4 pr-3 transition-colors hover:bg-neutral-50"
          >
            <span className={`absolute inset-y-3 left-0 w-1 ${zeroed.length > 0 ? "bg-red-500" : "bg-emerald-500"}`} />
            <p className="flex items-center gap-1.5 text-xs font-medium text-neutral-500">
              <PackageX className="h-3.5 w-3.5 text-neutral-400" />
              Zeradas no estoque
            </p>
            <p className="mt-1.5 text-3xl font-semibold leading-none tabular-nums text-neutral-900">{zeroed.length}</p>
          </Link>
          <Link
            href="/compras/materias-primas/recebimento"
            className="relative rounded-xl border border-neutral-200 bg-white py-3 pl-4 pr-3 transition-colors hover:bg-neutral-50"
          >
            <span className={`absolute inset-y-3 left-0 w-1 ${late.length > 0 ? "bg-orange-500" : "bg-emerald-500"}`} />
            <p className="flex items-center gap-1.5 text-xs font-medium text-neutral-500">
              <Truck className="h-3.5 w-3.5 text-neutral-400" />
              Entregas em atraso
            </p>
            <p className="mt-1.5 text-3xl font-semibold leading-none tabular-nums text-neutral-900">{late.length}</p>
          </Link>
          <Link
            href="/compras/materias-primas/recebimento"
            className="relative rounded-xl border border-neutral-200 bg-white py-3 pl-4 pr-3 transition-colors hover:bg-neutral-50"
          >
            <span className={`absolute inset-y-3 left-0 w-1 ${missed.length > 0 ? "bg-red-400" : "bg-emerald-500"}`} />
            <p className="flex items-center gap-1.5 text-xs font-medium text-neutral-500">
              <PackageMinus className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
              Faltaram no pedido
            </p>
            <p className="mt-1.5 text-3xl font-semibold leading-none tabular-nums text-neutral-900">{missed.length}</p>
          </Link>
        </div>

        {allClear && (
          <p className="flex items-center gap-2 text-sm text-neutral-500">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            Tudo certo: nenhuma matéria-prima zerada, entrega atrasada ou item em falta no pedido.
          </p>
        )}

        {zeroed.length > 0 && (
          <section>
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
              Acabou no estoque
            </p>
            <ul className="space-y-1">
              {zeroed.slice(0, LIST_SIZE).map((m) => (
                <li key={m.id}>
                  <Link
                    href="/compras/materias-primas/relatorio"
                    className="relative flex items-center justify-between gap-3 rounded-lg border border-neutral-100 bg-white py-2 pl-4 pr-3 text-sm hover:bg-neutral-50"
                  >
                    <span className="absolute inset-y-2 left-0 w-1 bg-red-500" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-neutral-900">{m.name}</span>
                      <span className="block text-xs text-neutral-500">contado em {dayLabel(m.countDate)}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-600">0 {m.unit}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {zeroed.length > LIST_SIZE && (
              <Link href="/compras/materias-primas/relatorio" className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline">
                + {zeroed.length - LIST_SIZE} outras zeradas <ChevronRight className="h-3 w-3" />
              </Link>
            )}
          </section>
        )}

        {late.length > 0 && (
          <section>
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
              <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
              Fornecedor atrasado
            </p>
            <ul className="space-y-1">
              {late.slice(0, LIST_SIZE).map(({ item, days }) => (
                <li key={item.id}>
                  <Link
                    href="/compras/materias-primas/recebimento"
                    className="relative flex items-center justify-between gap-3 rounded-lg border border-neutral-100 bg-white py-2 pl-4 pr-3 text-sm hover:bg-neutral-50"
                  >
                    <span className="absolute inset-y-2 left-0 w-1 bg-orange-500" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-neutral-900">{item.name}</span>
                      <span className="block truncate text-xs text-neutral-500">
                        {item.supplierName}
                        {item.quantity !== null ? ` · ${fmt(item.quantity)} ${item.unit ?? ""}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-600">
                      {days} {days === 1 ? "dia" : "dias"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {late.length > LIST_SIZE && (
              <Link href="/compras/materias-primas/recebimento" className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline">
                + {late.length - LIST_SIZE} outras em atraso <ChevronRight className="h-3 w-3" />
              </Link>
            )}
          </section>
        )}

        {missed.length > 0 && (
          <section>
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
              <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
              Faltou no pedido
            </p>
            <ul className="space-y-1">
              {missed.slice(0, LIST_SIZE).map((m) => (
                <li key={m.id}>
                  <Link
                    href="/compras/materias-primas/recebimento"
                    className="relative flex items-center justify-between gap-3 rounded-lg border border-neutral-100 bg-white py-2 pl-4 pr-3 text-sm hover:bg-neutral-50"
                  >
                    <span className="absolute inset-y-2 left-0 w-1 bg-red-400" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-neutral-900">{m.name}</span>
                      <span className="block truncate text-xs text-neutral-500">
                        {m.supplier_name}
                        {m.quantity !== null ? ` · ${fmt(Number(m.quantity))} ${m.unit ?? ""}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-500">faltou</span>
                  </Link>
                </li>
              ))}
            </ul>
            {missed.length > LIST_SIZE && (
              <Link href="/compras/materias-primas/recebimento" className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-red-500 hover:underline">
                + {missed.length - LIST_SIZE} outras em falta <ChevronRight className="h-3 w-3" />
              </Link>
            )}
          </section>
        )}

        <Link
          href="/compras/materias-primas"
          className="flex items-center justify-center gap-1 rounded-xl bg-neutral-100 px-3 py-2 text-sm font-semibold text-neutral-800 hover:bg-neutral-200"
        >
          Abrir Compras › Matérias-primas <ChevronRight className="h-4 w-4" />
        </Link>
      </CardContent>
    </Card>
  );
}
