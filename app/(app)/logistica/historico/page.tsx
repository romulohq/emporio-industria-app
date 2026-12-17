import Link from "next/link";
import { CheckCircle2, ChevronRight, CircleDashed, Clock, MapPin, MinusCircle, Route, Truck, Timer } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { DriverAvatar, driverAccent } from "@/components/logistics/driver-avatar";
import { addDaysISO, fortalezaDateISO, formatBrDate, weekdayOfISODate } from "@/lib/dates";
import { WEEKDAY_LABELS } from "@/lib/format/labels";
import { formatClock, formatMinutes } from "@/lib/logistics/format";
import { mapsUrl } from "@/lib/logistics/geo";
import { loadHistory, type HistoryStop } from "@/lib/logistics/history";
import { firstTripDate } from "@/lib/logistics/report-data";
import { periodStart } from "@/lib/logistics/metrics";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PERIODS = [
  { key: "7", label: "7 dias" },
  { key: "30", label: "30 dias" },
  { key: "90", label: "90 dias" },
  { key: "all", label: "Tudo" },
] as const;
type PeriodKey = (typeof PERIODS)[number]["key"];

const MONTHS = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

const STATUS_STYLE: Record<HistoryStop["status"], { label: string; badge: string; dot: string; icon: React.ReactNode }> = {
  done: { label: "Concluída", badge: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500", icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
  skipped: { label: "Pulada", badge: "bg-red-50 text-red-700", dot: "bg-red-500", icon: <MinusCircle className="h-3.5 w-3.5" /> },
  arrived: { label: "Na loja", badge: "bg-amber-50 text-amber-700", dot: "bg-amber-500", icon: <MapPin className="h-3.5 w-3.5" /> },
  pending: { label: "Não feita", badge: "bg-neutral-100 text-neutral-500", dot: "bg-neutral-300", icon: <CircleDashed className="h-3.5 w-3.5" /> },
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const percent = (part: number, total: number) => (total === 0 ? 0 : Math.round((part / total) * 100));

export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const period: PeriodKey = PERIODS.some((x) => x.key === p) ? (p as PeriodKey) : "30";

  // lido pelo servidor: a tela é liberada pelo menu Logística e quem tem o menu vê tudo (inclusive os nomes das lojas)
  const admin = createAdminClient();
  const today = fortalezaDateISO();
  const from = periodStart(period, today, await firstTripDate(admin));
  const { days, drivers, vehicles } = await loadHistory(admin, from, today);

  const lookOf = new Map([...drivers].sort((a, b) => (a.created_at < b.created_at ? -1 : 1)).map((d, i) => [d.id, i]));
  const driverName = (id: string | null) => (id ? (drivers.find((d) => d.id === id)?.name ?? "Motorista removido") : "Sem motorista");
  const vehicleName = (id: string | null) => (id ? (vehicles.find((v) => v.id === id)?.name ?? null) : null);

  const totalDeliveries = days.reduce((sum, d) => sum + d.deliveries, 0);
  const totalTrips = days.reduce((sum, d) => sum + d.trips.length, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-neutral-900">Histórico de entregas</p>
          <p className="text-xs text-neutral-500">
            {formatBrDate(from)} a {formatBrDate(today)} · {plural(days.length, "dia", "dias")} com rota, {plural(totalTrips, "rota", "rotas")}, {plural(totalDeliveries, "entrega", "entregas")}
          </p>
        </div>
        <div className="flex gap-1 rounded-xl bg-neutral-100 p-1">
          {PERIODS.map((x) => (
            <Link
              key={x.key}
              href={`/logistica/historico?p=${x.key}`}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium",
                period === x.key ? "bg-[#6b5be6] text-white shadow-sm" : "text-neutral-600 hover:bg-white"
              )}
            >
              {x.label}
            </Link>
          ))}
        </div>
      </div>

      {days.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center">
          <Truck className="mx-auto h-8 w-8 text-neutral-300" />
          <p className="mt-3 text-sm font-semibold text-neutral-700">Nenhuma rota executada neste período</p>
          <p className="mt-1 text-sm text-neutral-500">As rotas aparecem aqui depois que o motorista inicia ou marca paradas no celular.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {days.map((day, dayIndex) => {
            const [, month, dayNumber] = day.date.split("-");
            const weekday = WEEKDAY_LABELS[weekdayOfISODate(day.date)];
            const isToday = day.date === today;
            const rate = percent(day.deliveries, day.planned);
            return (
              <li key={day.date}>
                <details open={dayIndex === 0} className="group/day overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
                  <summary className="flex cursor-pointer list-none items-center gap-4 p-4 hover:bg-neutral-50 [&::-webkit-details-marker]:hidden">
                    <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-[#6b5be6]/10 text-[#6b5be6]">
                      <span className="text-xl font-bold leading-none">{dayNumber}</span>
                      <span className="mt-0.5 text-[10px] font-bold tracking-wide">{MONTHS[Number(month) - 1]}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-base font-bold text-neutral-900">
                        {weekday}, {formatBrDate(day.date)}
                        {isToday && <span className="rounded-full bg-[#6b5be6] px-2 py-0.5 text-[10px] font-bold uppercase text-white">Hoje</span>}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-700">{plural(day.trips.length, "rota", "rotas")}</span>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">{plural(day.deliveries, "entrega", "entregas")}</span>
                        {day.skipped > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 font-medium text-red-700">{plural(day.skipped, "pulada", "puladas")}</span>}
                        {day.driverIds.length > 0 && (
                          <span className="flex items-center gap-1 pl-1 text-neutral-500">
                            {day.driverIds.map((id) => (
                              <span key={id} className="flex items-center gap-1">
                                <DriverAvatar index={lookOf.get(id) ?? null} size={18} />
                                <span className="font-medium text-neutral-700">{driverName(id)}</span>
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="hidden w-40 shrink-0 sm:block">
                      <div className="mb-1 flex justify-between text-[11px] text-neutral-500">
                        <span>Concluído</span>
                        <span className="font-bold text-neutral-800">{rate}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
                        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${rate}%` }} />
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 shrink-0 text-neutral-400 transition-transform group-open/day:rotate-90" />
                  </summary>

                  <div className="space-y-2 border-t border-neutral-100 bg-neutral-50/60 p-3">
                    {day.trips.map((trip) => {
                      const accent = driverAccent(trip.driverId ? (lookOf.get(trip.driverId) ?? null) : null);
                      const vehicle = vehicleName(trip.vehicleId);
                      return (
                        <details key={trip.id} className="group/trip overflow-hidden rounded-xl border border-neutral-200 bg-white" style={{ borderLeft: `4px solid ${accent}` }}>
                          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-3 py-2.5 hover:bg-neutral-50 [&::-webkit-details-marker]:hidden">
                            <DriverAvatar index={trip.driverId ? (lookOf.get(trip.driverId) ?? null) : null} size={36} />
                            <div className="min-w-0 flex-1">
                              <p className="flex items-center gap-1.5 truncate text-sm font-bold text-neutral-900">
                                <Route className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                                {trip.name}
                              </p>
                              <p className="truncate text-xs text-neutral-500">
                                {driverName(trip.driverId)}
                                {vehicle ? ` · ${vehicle}` : ""}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600">
                              <span className="flex items-center gap-1" title="Saída e fim da rota">
                                <Clock className="h-3.5 w-3.5 text-neutral-400" />
                                {trip.startedAt ? formatClock(trip.startedAt) : "—"} → {trip.finishedAt ? formatClock(trip.finishedAt) : "—"}
                              </span>
                              {trip.minutes !== null && (
                                <span className="flex items-center gap-1" title="Duração da rota">
                                  <Timer className="h-3.5 w-3.5 text-neutral-400" />
                                  {formatMinutes(Math.round(trip.minutes))}
                                </span>
                              )}
                              <span className="rounded-full px-2 py-0.5 font-bold text-white" style={{ backgroundColor: accent }}>
                                {trip.done}/{trip.stops.length} lojas
                              </span>
                            </div>
                            <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open/trip:rotate-90" />
                          </summary>

                          <ol className="divide-y divide-neutral-100 border-t border-neutral-100">
                            {trip.stops.map((stop, index) => {
                              // hoje a rota ainda está andando: o que falta é "A fazer", não "Não feita"
                              const style = isToday && stop.status === "pending" ? { ...STATUS_STYLE.pending, label: "A fazer" } : STATUS_STYLE[stop.status];
                              return (
                                <li key={stop.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 text-sm">
                                  <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white", style.dot)}>{index + 1}</span>
                                  <div className="min-w-0 flex-1 basis-48">
                                    <p className="truncate font-semibold text-neutral-900">
                                      {stop.label}
                                      {!stop.isStore && <span className="ml-1.5 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-neutral-500">avulsa</span>}
                                    </p>
                                    {stop.travelFromPrevious !== null && (
                                      <p className="text-[11px] text-neutral-400">{formatMinutes(Math.round(stop.travelFromPrevious))} de deslocamento desde a parada anterior</p>
                                    )}
                                    {stop.note && <p className="text-[11px] italic text-neutral-500">&ldquo;{stop.note}&rdquo;</p>}
                                  </div>
                                  <dl className="flex items-center gap-4 text-xs">
                                    <div className="w-14 text-center">
                                      <dt className="text-[10px] uppercase text-neutral-400">Chegada</dt>
                                      <dd className="font-bold tabular-nums text-neutral-800">{stop.arrivedAt ? formatClock(stop.arrivedAt) : "—"}</dd>
                                    </div>
                                    <div className="w-14 text-center">
                                      <dt className="text-[10px] uppercase text-neutral-400">Saída</dt>
                                      <dd className="font-bold tabular-nums text-neutral-800">{stop.doneAt ? formatClock(stop.doneAt) : "—"}</dd>
                                    </div>
                                    <div className="w-16 text-center">
                                      <dt className="text-[10px] uppercase text-neutral-400">Na loja</dt>
                                      <dd className="font-bold tabular-nums text-neutral-800">{stop.stayMinutes !== null ? formatMinutes(Math.round(stop.stayMinutes)) : "—"}</dd>
                                    </div>
                                  </dl>
                                  <span className={cn("inline-flex w-24 items-center justify-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold", style.badge)}>
                                    {style.icon}
                                    {style.label}
                                  </span>
                                  {stop.lat !== null && stop.lng !== null ? (
                                    <a
                                      href={mapsUrl(stop.lat, stop.lng)}
                                      target="_blank"
                                      rel="noreferrer"
                                      title="Ver no mapa onde o motorista marcou a chegada"
                                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[#6b5be6] hover:bg-[#6b5be6]/10"
                                    >
                                      <MapPin className="h-4 w-4" />
                                    </a>
                                  ) : (
                                    <span className="h-7 w-7" />
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        </details>
                      );
                    })}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-xs text-neutral-400">
        Aparecem os dias em que a rota foi iniciada ou alguma parada foi marcada. Os horários são os que o motorista marcou no celular (horário de Fortaleza);
        &ldquo;Na loja&rdquo; só aparece quando chegada e saída foram marcadas com mais de 1 minuto de diferença. Período de {formatBrDate(addDaysISO(from, 0))} a {formatBrDate(today)}.
      </p>
    </div>
  );
}
