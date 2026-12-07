import { createAdminClient } from "@/lib/supabase/admin";
import { LiveRefresh } from "@/components/logistics/live-refresh";
import {
  DriverAvatar,
  driverAccent,
} from "@/components/logistics/driver-avatar";
import { fortalezaDateISO, formatBrDate, weekdayOfISODate } from "@/lib/dates";
import { WEEKDAY_LABELS } from "@/lib/format/labels";
import {
  ensureDayTrips,
  loadDay,
  type DayStop,
  type DayTrip,
} from "@/lib/logistics/day";
import { formatClock, formatMinutes } from "@/lib/logistics/format";
import {
  averageStayMinutes,
  tripCounts,
  tripProgress,
  tripState,
} from "@/lib/logistics/stops";

export const dynamic = "force-dynamic";

const percentOf = (part: number, total: number) =>
  total === 0 ? 0 : Math.round((part / total) * 100);

type Period = "morning" | "afternoon";

/** Monitor no estilo da apuração de votos: o andamento da rota da manhã (verde), os motoristas e, se houver, a rota da tarde (vermelho). */
export default async function MonitorPage() {
  const admin = createAdminClient();
  const today = fortalezaDateISO();
  await ensureDayTrips(admin, today);
  const { trips, drivers } = await loadDay(admin, today);

  // o visual do boneco é fixo por motorista: a ordem em que foram cadastrados
  const lookOf = new Map(
    [...drivers]
      .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
      .map((d, i) => [d.id, i]),
  );

  // paradas sem período (rota extra, parada avulsa) contam na rota da manhã
  const split = trips.map((t) => ({
    ...t,
    morning: t.stops.filter((s) => s.period !== "afternoon"),
    afternoon: t.stops.filter((s) => s.period === "afternoon"),
  }));
  const hasAfternoon = split.some((t) => t.afternoon.length > 0);
  // viagens sem nenhuma parada continuam aparecendo na manhã (como "Sem paradas")
  const morningTrips = split.filter(
    (t) => t.morning.length > 0 || t.stops.length === 0,
  );
  const afternoonTrips = split.filter((t) => t.afternoon.length > 0);
  const showMorning = morningTrips.length > 0;

  const sum = (list: DayStop[][]) =>
    list.reduce(
      (acc, stops) => {
        const { resolved, total } = tripProgress(stops);
        return { resolved: acc.resolved + resolved, total: acc.total + total };
      },
      { resolved: 0, total: 0 },
    );
  const morning = sum(morningTrips.map((t) => t.morning));
  const afternoon = sum(afternoonTrips.map((t) => t.afternoon));

  return (
    <div className="space-y-4">
      <LiveRefresh />

      {trips.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-10 text-center text-sm text-neutral-500">
          Nenhuma entrega da Osório programada para hoje.
        </p>
      ) : (
        <>
          {showMorning && (
            <>
              <Summary
                period="morning"
                today={today}
                resolved={morning.resolved}
                total={morning.total}
              />
              <div className="space-y-3">
                {morningTrips.map((t) => (
                  <TripCard
                    key={t.trip.id}
                    data={t}
                    stops={t.morning}
                    lookOf={lookOf}
                  />
                ))}
              </div>
            </>
          )}

          {hasAfternoon && (
            <>
              <Summary
                period="afternoon"
                today={today}
                resolved={afternoon.resolved}
                total={afternoon.total}
              />
              <div className="space-y-3">
                {afternoonTrips.map((t) => (
                  <TripCard
                    key={t.trip.id}
                    data={t}
                    stops={t.afternoon}
                    lookOf={lookOf}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

const SUMMARY: Record<Period, { label: string; bg: string }> = {
  morning: { label: "Rota da manhã", bg: "bg-[#0a8f4e]" },
  afternoon: { label: "Rota da tarde", bg: "bg-[#d83a3a]" },
};

/** Cartão grande do andamento: verde para a rota da manhã, vermelho para a da tarde. */
function Summary({
  period,
  today,
  resolved,
  total,
}: {
  period: Period;
  today: string;
  resolved: number;
  total: number;
}) {
  const percent = percentOf(resolved, total);
  const { label, bg } = SUMMARY[period];
  return (
    <section className={`overflow-hidden rounded-2xl ${bg} text-white`}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 px-5 pt-4">
        <div>
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold uppercase tracking-widest text-white/80">
            Lojas atendidas
            <span className="rounded-md bg-white/20 px-2 py-0.5 text-[11px] tracking-wider text-white">
              {label}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-white/70">
            Hoje, {WEEKDAY_LABELS[weekdayOfISODate(today)].toLowerCase()}{" "}
            {formatBrDate(today)}
          </p>
        </div>
        <p className="text-right">
          <span className="text-4xl font-bold leading-none tracking-tight">
            {percent}%
          </span>
          <span className="ml-2 text-sm text-white/80">
            {resolved} de {total} lojas
          </span>
        </p>
      </div>
      <div className="mx-5 mb-4 mt-3 h-2.5 overflow-hidden rounded-full bg-black/20">
        <div
          className="h-full rounded-full bg-white transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>
    </section>
  );
}

/** Um motorista (uma viagem) com as paradas do período mostrado. */
function TripCard({
  data,
  stops,
  lookOf,
}: {
  data: DayTrip;
  stops: DayStop[];
  lookOf: Map<string, number>;
}) {
  const { routeName, driver, vehicle } = data;
  const state = tripState(stops);
  const { resolved, total } = tripProgress(stops);
  const percent = percentOf(resolved, total);
  const counts = tripCounts(stops);
  const average = averageStayMinutes(stops);
  const look = driver ? (lookOf.get(driver.id) ?? 0) : null;
  const accent = driverAccent(look);

  const badge =
    state.kind === "at_store"
      ? { label: "Na loja", className: "bg-emerald-100 text-emerald-800" }
      : state.kind === "on_the_way"
        ? { label: "A caminho", className: "bg-amber-100 text-amber-800" }
        : state.kind === "finished"
          ? { label: "Rota concluída", className: "bg-[#0a8f4e] text-white" }
          : state.kind === "not_started"
            ? {
                label: "Ainda não saiu",
                className: "bg-neutral-100 text-neutral-600",
              }
            : {
                label: "Sem paradas",
                className: "bg-neutral-100 text-neutral-600",
              };

  const current =
    state.kind === "at_store"
      ? {
          main: state.stop.name,
          note: state.stop.arrived_at
            ? `na loja desde ${formatClock(state.stop.arrived_at)}`
            : "na loja",
        }
      : state.kind === "on_the_way"
        ? { main: state.next.name, note: "a caminho" }
        : state.kind === "not_started"
          ? { main: state.next.name, note: "primeira parada, ainda não saiu" }
          : state.kind === "finished"
            ? { main: "Rota concluída", note: lastDoneNote(stops) }
            : { main: "Sem paradas", note: "" };

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white">
      <div className="flex items-center gap-4 px-5 py-4">
        <div
          className="shrink-0 rounded-full p-1"
          style={{ boxShadow: `0 0 0 3px ${accent}` }}
        >
          <DriverAvatar index={look} size={64} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="truncate text-lg font-semibold text-neutral-900">
              {driver ? (
                driver.name
              ) : (
                <span className="font-medium text-neutral-400">
                  Sem motorista
                </span>
              )}
            </p>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${badge.className}`}
            >
              {badge.label}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-neutral-500">
            {routeName}
            {" · "}
            {vehicle ? (
              [vehicle.name, vehicle.plate].filter(Boolean).join(" · ")
            ) : (
              <span className="text-neutral-400">sem veículo</span>
            )}
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-neutral-100">
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${percent}%`, backgroundColor: accent }}
            />
          </div>
        </div>

        <div className="shrink-0 text-right">
          <p className="text-4xl font-bold leading-none tracking-tight text-neutral-900">
            {percent}%
          </p>
          <p className="mt-1.5 text-xs text-neutral-500">
            {resolved} de {total} lojas
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-b-2xl border-t border-neutral-200 bg-neutral-200 sm:grid-cols-4">
        <Stat label="Lojas entregues" value={String(counts.delivered)} />
        <Stat
          label="Falta entregar"
          value={String(counts.remaining)}
          note={
            counts.skipped > 0
              ? `${counts.skipped} pulada${counts.skipped > 1 ? "s" : ""}`
              : undefined
          }
        />
        <Stat
          label="Duração média por loja"
          value={average === null ? "—" : formatMinutes(average)}
        />
        <Stat
          label="Status atual"
          value={current.main}
          note={current.note}
          small
        />
      </dl>
    </section>
  );
}

function Stat({
  label,
  value,
  note,
  small,
}: {
  label: string;
  value: string;
  note?: string;
  small?: boolean;
}) {
  return (
    <div className="bg-neutral-50 px-4 py-3">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">
        {label}
      </dt>
      <dd
        className={`mt-1 truncate font-semibold text-neutral-900 ${small ? "text-sm leading-6" : "text-xl"}`}
        title={value}
      >
        {value}
      </dd>
      {note && <p className="truncate text-xs text-neutral-400">{note}</p>}
    </div>
  );
}

function lastDoneNote(stops: DayStop[]): string {
  const last = [...stops]
    .filter((s) => s.done_at)
    .sort((a, b) => (a.done_at! < b.done_at! ? 1 : -1))[0];
  return last?.done_at ? `última parada às ${formatClock(last.done_at)}` : "";
}
