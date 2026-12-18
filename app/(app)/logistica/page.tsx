import { createAdminClient } from "@/lib/supabase/admin";
import { MapPin } from "lucide-react";
import { LiveRefresh } from "@/components/logistics/live-refresh";
import { TripTimeline } from "@/components/logistics/trip-timeline";
import { buildTimeline } from "@/lib/logistics/timeline";
import {
  DriverAvatar,
  driverAccent,
  driverTimelineColors,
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
import { agoLabel, mapsUrl, osmEmbedUrl } from "@/lib/logistics/geo";
import type { LogisticsTripPosition } from "@/lib/types/database.types";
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

/** O instante da renderização (a tela é montada no servidor a cada atualização). */
function currentMillis(): number {
  return Date.now();
}

/** Monitor no estilo da apuração de votos: o andamento da rota da manhã (verde), os motoristas e, se houver, a rota da tarde (vermelho). */
export default async function MonitorPage() {
  const admin = createAdminClient();
  const today = fortalezaDateISO();
  await ensureDayTrips(admin, today);
  const { trips, drivers } = await loadDay(admin, today);

  // a última posição que o celular de cada motorista enviou
  const lastPosition = new Map<string, LogisticsTripPosition>();
  await Promise.all(
    trips.map(async ({ trip }) => {
      const { data } = await admin
        .from("logistics_trip_positions")
        .select("*")
        .eq("trip_id", trip.id)
        .order("recorded_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data) lastPosition.set(trip.id, data as LogisticsTripPosition);
    }),
  );
  const nowMs = currentMillis();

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
      <LiveRefresh positions />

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
                    position={lastPosition.get(t.trip.id) ?? null}
                    nowMs={nowMs}
                    showStart
                    showLocation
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
                    position={lastPosition.get(t.trip.id) ?? null}
                    nowMs={nowMs}
                    showStart={false}
                    showLocation={t.morning.length === 0}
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
  position,
  nowMs,
  showStart,
  showLocation,
}: {
  data: DayTrip;
  stops: DayStop[];
  lookOf: Map<string, number>;
  position: LogisticsTripPosition | null;
  nowMs: number;
  /** mostra "saiu às ..." quando o motorista deu a partida (só no primeiro bloco do motorista) */
  showStart: boolean;
  /** mostra a localização do celular (uma vez por motorista) */
  showLocation: boolean;
}) {
  const { routeName, driver, vehicle } = data;
  const state = tripState(stops);
  const { resolved, total } = tripProgress(stops);
  const percent = percentOf(resolved, total);
  const counts = tripCounts(stops);
  const average = averageStayMinutes(stops);
  const look = driver ? (lookOf.get(driver.id) ?? 0) : null;
  const accent = driverAccent(look);
  // a linha do tempo do dia usa todas as paradas da viagem e aparece uma vez por motorista
  const timeline = showLocation
    ? buildTimeline({ startedAt: data.trip.started_at, stops: data.stops, nowMs, positionAt: position?.recorded_at ?? null })
    : null;

  // deu a partida no app mas ainda não marcou nenhuma loja
  const left =
    showStart && state.kind === "not_started" && data.trip.started_at
      ? data.trip.started_at
      : null;

  const badge = left
    ? { label: "A caminho", className: "bg-amber-100 text-amber-800" }
    : state.kind === "at_store"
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
          ? {
              main: state.next.name,
              note: left
                ? `saiu da Fábrica Osório às ${formatClock(left)}`
                : "primeira parada, ainda não saiu da Fábrica",
            }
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
          {timeline ? (
            <TripTimeline timeline={timeline} colors={driverTimelineColors(look)} />
          ) : (
            // outras rotas do mesmo motorista (sem linha do tempo) mantêm a barra de progresso
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-neutral-100">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${percent}%`, backgroundColor: accent }}
              />
            </div>
          )}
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

      {showLocation && data.trip.started_at && (
        <LocationRow position={position} nowMs={nowMs} />
      )}
    </section>
  );
}

/** Onde o motorista está, pela última posição do celular, com o mapa para abrir. */
function LocationRow({
  position,
  nowMs,
}: {
  position: LogisticsTripPosition | null;
  nowMs: number;
}) {
  if (!position) {
    return (
      <p className="flex items-center gap-1.5 border-t border-neutral-200 px-5 py-2.5 text-xs text-neutral-400">
        <MapPin className="h-3.5 w-3.5" /> Sem localização ainda. O celular do
        motorista não enviou nenhuma posição.
      </p>
    );
  }
  const minutes = Math.max(
    0,
    Math.round((nowMs - new Date(position.recorded_at).getTime()) / 60000),
  );
  const stale = minutes >= 10;
  return (
    <details className="group border-t border-neutral-200">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-xs [&::-webkit-details-marker]:hidden">
        <span
          className={`flex items-center gap-1.5 font-semibold ${stale ? "text-amber-700" : "text-emerald-700"}`}
        >
          <MapPin className="h-3.5 w-3.5" />
          {stale ? "Sem sinal" : "Localização"} · {agoLabel(minutes)}
        </span>
        {position.accuracy != null && (
          <span className="text-neutral-400">
            precisão de {Math.round(position.accuracy)} m
          </span>
        )}
        <span className="ml-auto font-medium text-neutral-500 group-open:hidden">
          Ver mapa
        </span>
        <span className="ml-auto hidden font-medium text-neutral-500 group-open:inline">
          Fechar mapa
        </span>
      </summary>
      <div className="space-y-2 px-5 pb-4">
        <iframe
          title="Localização do motorista"
          src={osmEmbedUrl(position.lat, position.lng)}
          className="h-64 w-full rounded-xl border border-neutral-200"
          loading="lazy"
        />
        <a
          href={mapsUrl(position.lat, position.lng)}
          target="_blank"
          rel="noreferrer"
          className="text-xs font-medium text-emerald-700 hover:underline"
        >
          Abrir no Google Maps
        </a>
      </div>
    </details>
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
