import Link from "next/link";
import { AlertOctagon, CheckCircle2, ChevronRight, PackageX, ShoppingBasket, Truck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { fortalezaDateISO } from "@/lib/dates";
import { Card, CardContent, CardHeader, CardIcon, CardTitle } from "@/components/ui/card";
import { shouldAlertLate, zeroedMaterials } from "@/lib/compras/alerts";
import { daysLate, type ReceivingItem } from "@/lib/compras/purchases";
import { displayName } from "@/lib/compras/stock-materials";
import type { PurchaseItem } from "@/lib/types/database.types";

const LIST_SIZE = 5;
const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
const dayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Alertas das matérias-primas no painel de entrada: o que está zerado no estoque (vai para o Relatório de compras)
 * e o que está em atraso na entrega (vai para o Recebimento em tempo real).
 */
export async function MaterialsAlertsCard() {
  const supabase = await createClient();
  const today = fortalezaDateISO();

  const [{ data: materials }, { data: counts }, { data: waiting }] = await Promise.all([
    supabase.from("stock_materials").select("id, name, unit, position").eq("active", true).order("position"),
    // a contagem mais recente de cada item vem primeiro
    supabase.from("stock_material_counts").select("material_id, quantity, count_date").order("count_date", { ascending: false }).limit(4000),
    supabase.from("purchase_items").select("*").eq("status", "aguardando"),
  ]);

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

  const allClear = zeroed.length === 0 && late.length === 0;

  return (
    <Card className={allClear ? "" : "border-red-200/80"}>
      <CardHeader className="justify-between">
        <div className="flex items-center gap-3">
          <CardIcon tone={allClear ? "green" : "red"}>
            <ShoppingBasket className="h-[18px] w-[18px]" strokeWidth={2.25} />
          </CardIcon>
          <CardTitle>Alertas das matérias-primas</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* resumo em duas pastilhas coloridas: vermelho = acabou, laranja = fornecedor atrasado */}
        <div className="grid grid-cols-2 gap-2">
          <Link
            href="/compras/materias-primas/relatorio"
            className={`rounded-xl border p-3 transition-colors ${zeroed.length > 0 ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100" : "border-green-200 bg-green-50 text-green-700 hover:bg-green-100"}`}
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold">
              <PackageX className="h-4 w-4" />
              Zeradas no estoque
            </p>
            <p className="mt-1 text-3xl font-extrabold leading-none tabular-nums">{zeroed.length}</p>
          </Link>
          <Link
            href="/compras/materias-primas/recebimento"
            className={`rounded-xl border p-3 transition-colors ${late.length > 0 ? "border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100" : "border-green-200 bg-green-50 text-green-700 hover:bg-green-100"}`}
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold">
              <Truck className="h-4 w-4" />
              Entregas em atraso
            </p>
            <p className="mt-1 text-3xl font-extrabold leading-none tabular-nums">{late.length}</p>
          </Link>
        </div>

        {allClear && (
          <p className="flex items-center gap-2 text-sm font-medium text-green-700">
            <CheckCircle2 className="h-4 w-4" />
            Tudo certo: nenhuma matéria-prima zerada nem entrega atrasada.
          </p>
        )}

        {zeroed.length > 0 && (
          <section>
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-red-600">
              <AlertOctagon className="h-3.5 w-3.5" />
              Acabou no estoque
            </p>
            <ul className="space-y-1">
              {zeroed.slice(0, LIST_SIZE).map((m) => (
                <li key={m.id}>
                  <Link
                    href="/compras/materias-primas/relatorio"
                    className="flex items-center justify-between gap-3 rounded-lg border-l-4 border-red-500 bg-red-50/60 px-3 py-2 text-sm hover:bg-red-50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-neutral-900">{m.name}</span>
                      <span className="block text-xs text-neutral-500">contado em {dayLabel(m.countDate)}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">0 {m.unit}</span>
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
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-orange-600">
              <Truck className="h-3.5 w-3.5" />
              Fornecedor atrasado
            </p>
            <ul className="space-y-1">
              {late.slice(0, LIST_SIZE).map(({ item, days }) => (
                <li key={item.id}>
                  <Link
                    href="/compras/materias-primas/recebimento"
                    className="flex items-center justify-between gap-3 rounded-lg border-l-4 border-orange-500 bg-orange-50/60 px-3 py-2 text-sm hover:bg-orange-50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-neutral-900">{item.name}</span>
                      <span className="block truncate text-xs text-neutral-500">
                        {item.supplierName}
                        {item.quantity !== null ? ` · ${fmt(item.quantity)} ${item.unit ?? ""}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-orange-500 px-2 py-0.5 text-xs font-bold text-white">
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
