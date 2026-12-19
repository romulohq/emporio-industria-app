import Link from "next/link";
import { requireUser } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { addDaysISO, dateToFortalezaISO, fortalezaDateISO } from "@/lib/dates";
import { KIND_LABEL, resolutionLabel } from "@/lib/compras/cycle";
import {
  MIN_EVALUATED,
  TIER_LABEL,
  suggestedLeadDays,
  supplierReliability,
  tierOf,
  type ReliabilityIncident,
  type ReliabilityItem,
  type ReliabilityTier,
} from "@/lib/compras/reliability";
import { ApplyLeadDaysButton } from "@/components/compras/apply-lead-days-button";
import type { PurchaseIncidentKind, PurchaseIncidentResolution, PurchaseStatus } from "@/lib/types/database.types";

const PERIODS = [30, 90, 180, 365];
const TIER_STYLE: Record<ReliabilityTier, { chip: string; bar: string }> = {
  confiavel: { chip: "bg-green-50 text-green-700", bar: "bg-green-500" },
  atencao: { chip: "bg-amber-50 text-amber-800", bar: "bg-amber-400" },
  critico: { chip: "bg-red-50 text-red-700", bar: "bg-red-500" },
  sem_dados: { chip: "bg-neutral-100 text-neutral-500", bar: "bg-neutral-300" },
};
const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(n);
const dayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

type ItemRow = {
  id: string;
  supplier_id: string | null;
  supplier_name: string;
  expected_date: string | null;
  status: PurchaseStatus;
  quantity: number | null;
  received_quantity: number | null;
  received_at: string | null;
  purchase_batches: { purchase_date: string } | { purchase_date: string }[] | null;
};

function KpiCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{label}</p>
      <p className="mt-0.5 text-2xl font-bold tabular-nums text-neutral-900">{value}</p>
      {hint && <p className="text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}

export default async function DesempenhoPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  await requireUser();
  const { dias } = await searchParams;
  const days = PERIODS.includes(Number(dias)) ? Number(dias) : 90;
  const today = fortalezaDateISO();
  const since = addDaysISO(today, -days);
  const supabase = await createClient();

  const [{ data: itemRows }, { data: incidentRows }, { data: suppliers }, { data: recent }] = await Promise.all([
    supabase
      .from("purchase_items")
      .select("id, supplier_id, supplier_name, expected_date, status, quantity, received_quantity, received_at, purchase_batches!inner(purchase_date)")
      .gte("purchase_batches.purchase_date", since)
      .limit(5000),
    supabase.from("purchase_incidents").select("item_id, kind, resolution, days_late").limit(5000),
    supabase.from("suppliers").select("id, default_lead_days"),
    supabase
      .from("purchase_incidents")
      .select("id, name, supplier_name, kind, resolution, new_expected_date, note, resolved_at")
      .order("resolved_at", { ascending: false })
      .limit(25),
  ]);

  const items: ReliabilityItem[] = ((itemRows ?? []) as unknown as ItemRow[]).map((r) => {
    const batch = Array.isArray(r.purchase_batches) ? r.purchase_batches[0] : r.purchase_batches;
    return {
      id: r.id,
      supplierId: r.supplier_id,
      supplierName: r.supplier_name,
      purchaseDate: batch?.purchase_date ?? since,
      expectedDate: r.expected_date,
      status: r.status,
      quantity: r.quantity === null ? null : Number(r.quantity),
      receivedQuantity: r.received_quantity === null ? null : Number(r.received_quantity),
      receivedDate: r.status === "recebido" && r.received_at ? dateToFortalezaISO(new Date(r.received_at)) : null,
    };
  });
  const incidents: ReliabilityIncident[] = (incidentRows ?? []).map((i) => ({
    itemId: i.item_id as string | null,
    kind: i.kind as PurchaseIncidentKind,
    resolution: i.resolution as PurchaseIncidentResolution,
    daysLate: i.days_late === null ? null : Number(i.days_late),
  }));
  const standardOf = new Map((suppliers ?? []).map((s) => [s.id as string, (s.default_lead_days as number | null) ?? null]));
  const rows = supplierReliability(items, incidents, today);

  const total = rows.reduce(
    (t, r) => ({ evaluated: t.evaluated + r.evaluated, onTime: t.onTime + r.onTime, late: t.late + r.late, missed: t.missed + r.missed, partial: t.partial + r.partial }),
    { evaluated: 0, onTime: 0, late: 0, missed: 0, partial: 0 }
  );
  const overallRate = total.evaluated > 0 ? Math.round((total.onTime / total.evaluated) * 100) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-neutral-500">Como cada fornecedor entregou, calculado a partir dos recebimentos e das devolutivas registradas.</p>
        <div className="inline-flex rounded-lg border border-neutral-200 bg-white p-0.5 text-sm">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={`/compras/materias-primas/desempenho?dias=${p}`}
              className={`rounded-md px-3 py-1 ${p === days ? "bg-neutral-900 font-semibold text-white" : "text-neutral-600 hover:bg-neutral-50"}`}
            >
              {p} dias
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Itens avaliados" value={String(total.evaluated)} hint={`compras dos últimos ${days} dias`} />
        <KpiCard label="Entregues no prazo" value={overallRate === null ? "—" : `${overallRate}%`} hint={`${total.onTime} de ${total.evaluated} itens`} />
        <KpiCard label="Atrasos" value={String(total.late)} hint="chegaram depois do previsto" />
        <KpiCard label="Faltas e a menos" value={String(total.missed + total.partial)} hint={`${total.missed} faltaram · ${total.partial} chegaram a menos`} />
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 bg-white px-4 py-8 text-center text-sm text-neutral-500">
          Ainda não há compras finalizadas neste período. Os números aparecem conforme os pedidos forem recebidos no Recebimento em tempo real.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-50 text-[11px] uppercase tracking-wide text-neutral-500">
              <tr>
                <th className="px-4 py-2">Fornecedor</th>
                <th className="px-3 py-2">No prazo</th>
                <th className="px-3 py-2 text-right">Itens</th>
                <th className="px-3 py-2 text-right">Atrasos</th>
                <th className="px-3 py-2 text-right">Faltas</th>
                <th className="px-3 py-2 text-right">A menos</th>
                <th className="px-3 py-2 text-right">Devolutivas</th>
                <th className="px-3 py-2">Prazo de entrega</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const tier = tierOf(r.onTimeRate, r.evaluated);
                const style = TIER_STYLE[tier];
                const standard = r.supplierId ? (standardOf.get(r.supplierId) ?? null) : null;
                const suggested = suggestedLeadDays(r);
                return (
                  <tr key={r.supplierId ?? r.supplierName} className="border-t border-neutral-100 align-middle">
                    <td className="px-4 py-2.5 font-medium text-neutral-800">{r.supplierName}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${style.chip}`}>{TIER_LABEL[tier]}</span>
                        {r.onTimeRate !== null && tier !== "sem_dados" && (
                          <>
                            <span className="h-1.5 w-16 overflow-hidden rounded-full bg-neutral-100">
                              <span className={`block h-full ${style.bar}`} style={{ width: `${r.onTimeRate}%` }} />
                            </span>
                            <span className="tabular-nums text-neutral-700">{r.onTimeRate}%</span>
                          </>
                        )}
                      </div>
                      {r.evaluated < MIN_EVALUATED && <p className="mt-0.5 text-[11px] text-neutral-400">só {r.evaluated} {r.evaluated === 1 ? "item avaliado" : "itens avaliados"}</p>}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-neutral-700">{r.evaluated}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-neutral-700">
                      {r.late}
                      {r.avgLateDays !== null && <span className="block text-[11px] text-neutral-400">média {fmt(r.avgLateDays)} d</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-neutral-700">{r.missed}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-neutral-700">{r.partial}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-neutral-700">
                      {r.incidents}
                      {r.switchedAway > 0 && <span className="block text-[11px] text-orange-600">{r.switchedAway} troca{r.switchedAway > 1 ? "s" : ""} de fornecedor</span>}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-neutral-600">
                      <div>
                        Padrão: <span className="font-medium text-neutral-800">{standard ? `${standard} d` : "—"}</span>
                        {r.avgActualDays !== null && (
                          <>
                            {" · "}Real: <span className="font-medium text-neutral-800">{fmt(r.avgActualDays)} d</span>
                          </>
                        )}
                      </div>
                      {r.supplierId && suggested !== null && suggested !== standard && r.evaluated >= MIN_EVALUATED && (
                        <div className="mt-1">
                          <ApplyLeadDaysButton supplierId={r.supplierId} days={suggested} name={r.supplierName} />
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <section className="rounded-xl border border-neutral-200 bg-white">
        <h2 className="px-4 py-3 text-sm font-semibold text-neutral-900">Últimas devolutivas registradas</h2>
        {(recent ?? []).length === 0 ? (
          <p className="border-t border-neutral-100 px-4 py-4 text-sm text-neutral-500">Nenhuma devolutiva ainda. Elas aparecem aqui quando as incidências do ciclo de compras forem resolvidas.</p>
        ) : (
          <ul className="divide-y divide-neutral-100 border-t border-neutral-100">
            {(recent ?? []).map((r) => (
              <li key={r.id as string} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2 text-xs text-neutral-600">
                <span className="tabular-nums text-neutral-400">{dayLabel(dateToFortalezaISO(new Date(r.resolved_at as string)))}</span>
                <span className="font-medium text-neutral-800">{r.name as string}</span>
                <span>{r.supplier_name as string}</span>
                <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-600">{KIND_LABEL[r.kind as PurchaseIncidentKind]}</span>
                <span className="text-neutral-400">→</span>
                <span className="font-medium text-green-700">
                  {resolutionLabel(r.resolution as PurchaseIncidentResolution, r.kind as PurchaseIncidentKind)}
                  {r.new_expected_date ? ` (até ${dayLabel(r.new_expected_date as string)})` : ""}
                </span>
                {r.note ? <span className="italic text-neutral-500">“{r.note as string}”</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
