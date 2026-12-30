import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, MapPin, Plus, RotateCcw, X } from "lucide-react";
import { requireUser } from "@/lib/auth/get-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { LiveRefresh } from "@/components/logistics/live-refresh";
import { DeleteExtraTripButton } from "@/components/logistics/delete-extra-trip-button";
import { DismissTripButton } from "@/components/logistics/dismiss-trip-button";
import { TripAssignment } from "@/components/logistics/trip-assignment";
import { addDaysISO, fortalezaDateISO, formatBrDate, weekdayOfISODate } from "@/lib/dates";
import { WEEKDAY_LABELS } from "@/lib/format/labels";
import { dismissedCars, ensureDayTrips, loadDay, osorioStores, routeStores, type DayStop } from "@/lib/logistics/day";
import { formatClock, pickDate } from "@/lib/logistics/format";
import { mapsUrl } from "@/lib/logistics/geo";
import type { LogisticsStopStatus } from "@/lib/types/database.types";
import { addStop, createExtraTrip, moveStop, removeStop, resetTrip, restoreTrip, setStopStatus } from "../actions";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<LogisticsStopStatus, { text: string; className: string }> = {
  pending: { text: "Pendente", className: "bg-neutral-100 text-neutral-500" },
  arrived: { text: "Na loja", className: "bg-emerald-50 text-emerald-700" },
  done: { text: "Concluída", className: "bg-neutral-800 text-white" },
  skipped: { text: "Pulada", className: "bg-amber-50 text-amber-700" },
};

const smallButton =
  "inline-flex h-7 items-center justify-center gap-1 rounded-md border border-neutral-200 bg-white px-2 text-xs font-medium text-neutral-600 hover:bg-neutral-50";

export default async function RotasDoDiaPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const today = fortalezaDateISO();
  const date = pickDate((await searchParams).data, today);
  const { profile } = await requireUser();
  const admin = createAdminClient();
  await ensureDayTrips(admin, date);
  const { routes, trips, drivers, vehicles } = await loadDay(admin, date);
  const storesByRoute = new Map(await Promise.all(routes.map(async (r) => [r.id, await routeStores(admin, r.id)] as const)));
  const dismissed = date >= today ? await dismissedCars(admin, date) : [];
  const allStores = trips.some((t) => !t.trip.route_id) ? await osorioStores(admin) : [];

  return (
    <div className="space-y-5">
      <LiveRefresh />

      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/logistica/rotas?data=${addDaysISO(date, -1)}`} className={smallButton} aria-label="Dia anterior">
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <form className="flex items-center gap-2">
          <input
            type="date"
            name="data"
            defaultValue={date}
            className="h-7 rounded-md border border-neutral-300 px-2 text-sm"
            aria-label="Dia da rota"
          />
          <button type="submit" className={smallButton}>
            Ir
          </button>
        </form>
        <Link href={`/logistica/rotas?data=${addDaysISO(date, 1)}`} className={smallButton} aria-label="Próximo dia">
          <ChevronRight className="h-4 w-4" />
        </Link>
        {date !== today && (
          <Link href="/logistica/rotas" className="text-sm font-medium text-[#6b5be6] hover:underline">
            Hoje
          </Link>
        )}
        <span className="ml-auto text-sm font-medium text-neutral-700">
          {WEEKDAY_LABELS[weekdayOfISODate(date)]}, {formatBrDate(date)}
        </span>
      </div>

      <p className="text-xs text-neutral-500">
        Pré-montada a partir da aba Todas as marcas, em Rotas (Carro 1 e Carro 2). Mudar a ordem ou acrescentar paradas
        aqui vale só para este dia: as rotas fixas do sistema não mudam.
      </p>

      <form action={createExtraTrip} className="flex flex-wrap items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-4 py-3">
        <input type="hidden" name="trip_date" value={date} />
        <input
          name="name"
          placeholder="Nome da rota extra (opcional)"
          maxLength={60}
          className="h-8 min-w-[14rem] flex-1 rounded-md border border-neutral-300 px-2 text-sm"
          aria-label="Nome da rota extra"
        />
        <button type="submit" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#6b5be6] px-3 text-sm font-medium text-white hover:bg-[#5a4bd1]">
          <Plus className="h-4 w-4" />
          Adicionar rota extra
        </button>
        <p className="w-full text-xs text-neutral-400">Cria uma rota só para este dia, sem mexer nas rotas fixas do sistema. Depois é só adicionar as lojas.</p>
      </form>

      {trips.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-10 text-center text-sm text-neutral-500">
          {date < today ? "Nenhuma rota foi montada para este dia." : "Nenhum carro tem entrega neste dia."}
        </p>
      ) : (
        trips.map(({ trip, routeName, stops }) => {
          const inTrip = new Set(stops.map((s) => s.store_id).filter(Boolean));
          const candidates = trip.route_id ? (storesByRoute.get(trip.route_id) ?? []) : allStores;
          const freeStores = candidates.filter((s) => !inTrip.has(s.id));
          return (
            <section key={trip.id} className="rounded-2xl border border-neutral-200 bg-white">
              <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-neutral-100 px-5 py-4">
                <h2 className="text-base font-medium text-neutral-900">{routeName}</h2>
                <span className="text-xs text-neutral-400">{stops.length} paradas</span>
                <TripAssignment
                  key={`${trip.id}:${trip.driver_id}:${trip.vehicle_id}`}
                  tripId={trip.id}
                  driverId={trip.driver_id}
                  vehicleId={trip.vehicle_id}
                  drivers={drivers
                    .filter((d) => d.active || d.id === trip.driver_id)
                    .map((d) => ({ id: d.id, label: d.active ? d.name : `${d.name} (inativo)` }))}
                  vehicles={vehicles
                    .filter((v) => v.active || v.id === trip.vehicle_id)
                    .map((v) => ({ id: v.id, label: [v.name, v.plate].filter(Boolean).join(" · ") + (v.active ? "" : " (inativo)") }))}
                />
                {trip.car || trip.route_id ? (
                  <div className="ml-auto flex items-center gap-2">
                    <form action={resetTrip}>
                      <input type="hidden" name="trip_id" value={trip.id} />
                      <button type="submit" className={smallButton} title="Volta para as lojas e a ordem cadastradas em Rotas">
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restaurar rota padrão
                      </button>
                    </form>
                    {profile.is_admin && (
                      <DismissTripButton
                        tripId={trip.id}
                        name={routeName}
                        hasProgress={!!trip.started_at || stops.some((s) => s.status !== "pending")}
                      />
                    )}
                  </div>
                ) : (
                  <div className="ml-auto flex items-center gap-2">
                    <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">Rota extra</span>
                    <DeleteExtraTripButton tripId={trip.id} name={routeName} />
                  </div>
                )}
              </header>

              <ol className="divide-y divide-neutral-100">
                {stops.map((stop, index) => (
                  <StopRow key={stop.id} stop={stop} index={index} first={index === 0} last={index === stops.length - 1} />
                ))}
                {stops.length === 0 && <li className="px-5 py-4 text-sm text-neutral-400">Sem paradas. Adicione abaixo.</li>}
              </ol>

              <form action={addStop} className="flex flex-wrap items-center gap-2 border-t border-neutral-100 px-5 py-3">
                <input type="hidden" name="trip_id" value={trip.id} />
                <select name="store_id" defaultValue="" className="h-8 rounded-md border border-neutral-300 bg-white px-2 text-sm" aria-label="Loja">
                  <option value="">Adicionar loja…</option>
                  {freeStores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-neutral-400">ou</span>
                <input
                  name="label"
                  placeholder="Parada avulsa (ex.: serviço na loja)"
                  maxLength={80}
                  className="h-8 min-w-[14rem] flex-1 rounded-md border border-neutral-300 px-2 text-sm"
                />
                <input name="note" placeholder="Observação" maxLength={200} className="h-8 w-44 rounded-md border border-neutral-300 px-2 text-sm" />
                <button type="submit" className="h-8 rounded-md bg-[#6b5be6] px-3 text-sm font-medium text-white hover:bg-[#5a4bd1]">
                  Adicionar parada
                </button>
              </form>
            </section>
          );
        })
      )}

      {profile.is_admin && dismissed.length > 0 && (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-5 py-3">
          <p className="text-xs font-medium text-neutral-500">Carros tirados deste dia</p>
          <ul className="mt-2 space-y-1.5">
            {dismissed.map((r) => (
              <li key={r.car} className="flex items-center gap-3 text-sm text-neutral-700">
                <span className="flex-1">{r.name}</span>
                <form action={restoreTrip}>
                  <input type="hidden" name="trip_date" value={date} />
                  <input type="hidden" name="car" value={r.car} />
                  <button type="submit" className={smallButton} title="Volta a montar a rota deste carro neste dia">
                    <RotateCcw className="h-3.5 w-3.5" />
                    Trazer de volta
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function StopRow({ stop, index, first, last }: { stop: DayStop; index: number; first: boolean; last: boolean }) {
  const status = STATUS_LABEL[stop.status];
  const when = stop.status === "arrived" && stop.arrived_at ? ` · ${formatClock(stop.arrived_at)}` : stop.status === "done" && stop.done_at ? ` · ${formatClock(stop.done_at)}` : "";
  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-2.5">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-xs font-medium text-neutral-600">
        {index + 1}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-neutral-900">
          <span className="truncate">{stop.name}</span>
          {!stop.store_id && <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">Avulsa</span>}
          {stop.period && (
            <span className="text-[11px] font-normal text-neutral-400">{stop.period === "morning" ? "Manhã" : "Tarde"}</span>
          )}
        </p>
        {stop.note && <p className="text-xs text-neutral-500">{stop.note}</p>}
      </div>

      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${status.className}`}>
        {status.text}
        {when}
      </span>

      {stop.arrived_lat != null && stop.arrived_lng != null && (
        <a
          href={mapsUrl(stop.arrived_lat, stop.arrived_lng)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
          title="Onde o motorista estava no check-in"
        >
          <MapPin className="h-3.5 w-3.5" />
          Check-in no mapa
        </a>
      )}

      <div className="flex items-center gap-1">
        {stop.status === "pending" && (
          <>
            <StatusButton stopId={stop.id} status="arrived" label="Cheguei" />
            <StatusButton stopId={stop.id} status="skipped" label="Pular" />
          </>
        )}
        {stop.status === "arrived" && <StatusButton stopId={stop.id} status="done" label="Concluir" />}
        {(stop.status === "done" || stop.status === "skipped") && <StatusButton stopId={stop.id} status="pending" label="Reabrir" />}

        <MoveButton stopId={stop.id} direction="up" disabled={first} />
        <MoveButton stopId={stop.id} direction="down" disabled={last} />
        <form action={removeStop}>
          <input type="hidden" name="stop_id" value={stop.id} />
          <button type="submit" className={`${smallButton} hover:border-red-200 hover:text-red-600`} aria-label={`Tirar ${stop.name} da rota`} title="Tirar da rota deste dia">
            <X className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </li>
  );
}

function StatusButton({ stopId, status, label }: { stopId: string; status: LogisticsStopStatus; label: string }) {
  return (
    <form action={setStopStatus}>
      <input type="hidden" name="stop_id" value={stopId} />
      <input type="hidden" name="status" value={status} />
      <button type="submit" className={smallButton}>
        {label}
      </button>
    </form>
  );
}

function MoveButton({ stopId, direction, disabled }: { stopId: string; direction: "up" | "down"; disabled: boolean }) {
  const Icon = direction === "up" ? ArrowUp : ArrowDown;
  return (
    <form action={moveStop}>
      <input type="hidden" name="stop_id" value={stopId} />
      <input type="hidden" name="direction" value={direction} />
      <button
        type="submit"
        disabled={disabled}
        className={`${smallButton} disabled:cursor-not-allowed disabled:opacity-30`}
        aria-label={direction === "up" ? "Subir parada" : "Descer parada"}
      >
        <Icon className="h-3.5 w-3.5" />
      </button>
    </form>
  );
}
