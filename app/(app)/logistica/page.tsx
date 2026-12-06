import { createAdminClient } from "@/lib/supabase/admin";
import { LiveRefresh } from "@/components/logistics/live-refresh";
import { fortalezaDateISO, formatBrDate, weekdayOfISODate } from "@/lib/dates";
import { WEEKDAY_LABELS } from "@/lib/format/labels";
import { ensureDayTrips, loadDay, type DayStop } from "@/lib/logistics/day";
import { formatClock } from "@/lib/logistics/format";
import { tripProgress, tripState } from "@/lib/logistics/stops";

export const dynamic = "force-dynamic";

/** Monitor: em qual loja está cada motorista hoje. Só isso. */
export default async function MonitorPage() {
  const admin = createAdminClient();
  const today = fortalezaDateISO();
  await ensureDayTrips(admin, today);
  const { trips } = await loadDay(admin, today);

  return (
    <div className="space-y-5">
      <LiveRefresh />
      <p className="text-sm text-neutral-500">
        Hoje, {WEEKDAY_LABELS[weekdayOfISODate(today)].toLowerCase()} {formatBrDate(today)}
      </p>

      {trips.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-10 text-center text-sm text-neutral-500">
          Nenhuma entrega da Osório programada para hoje.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {trips.map(({ trip, routeName, stops, driver, vehicle }) => {
            const state = tripState(stops);
            const { resolved, total } = tripProgress(stops);
            const percent = total === 0 ? 0 : Math.round((resolved / total) * 100);

            const status =
              state.kind === "at_store"
                ? { dot: "bg-emerald-500 animate-pulse", label: "Na loja", title: state.stop.name, note: state.stop.arrived_at ? `desde ${formatClock(state.stop.arrived_at)}` : "" }
                : state.kind === "on_the_way"
                  ? { dot: "bg-amber-400", label: "A caminho de", title: state.next.name, note: "" }
                  : state.kind === "not_started"
                    ? { dot: "bg-neutral-300", label: "Ainda não saiu", title: state.next.name, note: "primeira parada" }
                    : state.kind === "finished"
                      ? { dot: "bg-neutral-800", label: "Rota concluída", title: "", note: lastDoneNote(stops) }
                      : { dot: "bg-neutral-300", label: "Sem paradas", title: "", note: "" };

            const upcoming = state.kind === "at_store" ? stops.find((s) => s.status === "pending") : undefined;

            return (
              <section key={trip.id} className="rounded-2xl border border-neutral-200 bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-lg font-medium text-neutral-900">
                      {driver ? driver.name : <span className="text-neutral-400">Sem motorista</span>}
                    </p>
                    <p className="text-xs text-neutral-400">{routeName}</p>
                  </div>
                  <p className="shrink-0 text-right text-xs text-neutral-500">
                    {vehicle ? [vehicle.name, vehicle.plate].filter(Boolean).join(" · ") : <span className="text-neutral-400">Sem veículo</span>}
                  </p>
                </div>

                <div className="mt-6 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-neutral-500">
                  <span className={`h-2 w-2 rounded-full ${status.dot}`} />
                  {status.label}
                </div>
                {status.title && <p className="mt-1 text-2xl font-medium tracking-tight text-neutral-900">{status.title}</p>}
                {status.note && <p className="mt-0.5 text-sm text-neutral-500">{status.note}</p>}
                {upcoming && <p className="mt-0.5 text-sm text-neutral-400">Depois: {upcoming.name}</p>}

                <div className="mt-6">
                  <div className="h-1 overflow-hidden rounded-full bg-neutral-100">
                    <div className="h-full rounded-full bg-[#6b5be6] transition-all" style={{ width: `${percent}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs text-neutral-400">
                    {resolved} de {total} paradas
                  </p>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function lastDoneNote(stops: DayStop[]): string {
  const last = [...stops].filter((s) => s.done_at).sort((a, b) => (a.done_at! < b.done_at! ? 1 : -1))[0];
  return last?.done_at ? `última parada às ${formatClock(last.done_at)}` : "";
}
