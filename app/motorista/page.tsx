import { Check, LogOut, Truck } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { AutoRefresh } from "@/components/motorista/auto-refresh";
import { LoginForm } from "@/components/motorista/login-form";
import { LocatedButton } from "@/components/motorista/located-button";
import { LocationGate } from "@/components/motorista/location-gate";
import { LocationTracker } from "@/components/motorista/location-tracker";
import { fortalezaDateISO, formatBrDate } from "@/lib/dates";
import { ensureDayTrips, loadDay, type DayStop, type DayTrip } from "@/lib/logistics/day";
import { formatClock, formatMinutes } from "@/lib/logistics/format";
import { tripProgress, tripState } from "@/lib/logistics/stops";
import { appColor, currentDriver } from "@/lib/logistics/driver-session";
import { logoutDriver } from "./actions";

export const dynamic = "force-dynamic";

const ORANGE = "#f28c2e";
const INK = "#14284b";

export default async function MotoristaPage() {
  const color = await appColor();
  const driver = await currentDriver();

  if (!driver) {
    return (
      <main className="flex min-h-dvh flex-col justify-center px-6 pb-12 pt-[max(2.5rem,env(safe-area-inset-top))]">
        <div className="mb-10 text-center">
          <span className="mx-auto mb-5 flex h-24 w-24 items-center justify-center rounded-[1.75rem] text-white shadow-lg" style={{ backgroundColor: color }}>
            <Truck className="h-12 w-12" />
          </span>
          <h1 className="text-3xl font-extrabold leading-tight" style={{ color: INK }}>
            Motorista Fábrica App
          </h1>
          <p className="mt-2 text-base text-neutral-500">Entre para ver a rota de hoje.</p>
        </div>
        <LoginForm color={color} />
      </main>
    );
  }

  const admin = createAdminClient();
  const today = fortalezaDateISO();
  await ensureDayTrips(admin, today);
  const { trips } = await loadDay(admin, today);
  const mine = trips.filter((t) => t.driver?.id === driver.id);
  const firstName = driver.name.trim().split(/\s+/)[0];

  return (
    <main className="pb-10">
      <AutoRefresh />
      {mine.length === 0 ? (
        <>
          <Header color={color} greeting={`Olá, ${firstName}`} title="Sem viagem hoje" subtitle={formatBrDate(today)} />
          <p className="mx-4 mt-6 rounded-2xl bg-white px-5 py-8 text-center text-sm text-neutral-500">
            Ainda não há uma viagem para você hoje. Quando a logística montar a sua rota, ela aparece aqui sozinha.
          </p>
        </>
      ) : (
        mine.map((trip, index) => (
          <TripView
            key={trip.trip.id}
            trip={trip}
            color={color}
            greeting={index === 0 ? `Olá, ${firstName} · Viagem de hoje` : "Outra viagem de hoje"}
            today={today}
          />
        ))
      )}
    </main>
  );
}

function Header({
  color,
  greeting,
  title,
  subtitle,
  progress,
}: {
  color: string;
  greeting: string;
  title: string;
  subtitle: string;
  progress?: { resolved: number; total: number };
}) {
  const percent = progress && progress.total > 0 ? Math.round((progress.resolved / progress.total) * 100) : 0;
  return (
    <header className="px-5 pb-5 pt-[max(1.5rem,env(safe-area-inset-top))] text-white" style={{ backgroundColor: color }}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-white/75">{greeting}</p>
        <form action={logoutDriver}>
          <button type="submit" className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-white/75 hover:bg-white/10" aria-label="Sair">
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </button>
        </form>
      </div>
      <h1 className="mt-1 text-2xl font-extrabold leading-tight">{title}</h1>
      <p className="mt-1 text-sm text-white/75">{subtitle}</p>
      {progress && (
        <div className="mt-4 flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/20">
            <div className="h-full rounded-full" style={{ width: `${percent}%`, backgroundColor: ORANGE }} />
          </div>
          <p className="shrink-0 text-sm font-bold">
            {progress.resolved} de {progress.total} entregues
          </p>
        </div>
      )}
    </header>
  );
}

function TripView({ trip, color, greeting, today }: { trip: DayTrip; color: string; greeting: string; today: string }) {
  const { stops, routeName, vehicle } = trip;
  const state = tripState(stops);
  const progress = tripProgress(stops);
  const subtitle = [formatBrDate(today), vehicle?.name, vehicle?.plate].filter(Boolean).join(" · ");
  const current = state.kind === "at_store" ? state.stop : state.kind === "on_the_way" || state.kind === "not_started" ? state.next : null;
  const position = current ? stops.findIndex((s) => s.id === current.id) + 1 : 0;
  // a viagem começou quando o motorista deu a partida (ou, em viagens antigas, quando já marcou alguma parada)
  const started = !!trip.trip.started_at || stops.some((s) => s.status !== "pending");
  const tracking = started && state.kind !== "finished" && state.kind !== "empty";

  return (
    <section className="mb-6">
      <Header color={color} greeting={greeting} title={routeName} subtitle={subtitle} progress={progress} />

      <div className="px-4">
        {state.kind !== "finished" && state.kind !== "empty" && <LocationGate started={started} color={color} />}
        {current ? (
          <CurrentStop
            tripId={trip.trip.id}
            stop={current}
            position={position}
            arrived={state.kind === "at_store"}
            started={started}
            color={color}
          />
        ) : (
          <div className="mt-5 rounded-2xl border-2 border-emerald-500 bg-white px-5 py-6 text-center">
            <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <Check className="h-6 w-6" />
            </span>
            <p className="text-lg font-bold" style={{ color: INK }}>
              {state.kind === "empty" ? "Sem paradas nesta viagem" : "Rota concluída"}
            </p>
            {state.kind === "finished" && <p className="mt-1 text-sm text-neutral-500">Todas as paradas foram resolvidas. Bom trabalho!</p>}
          </div>
        )}

        {tracking && <LocationTracker tripId={trip.trip.id} />}

        <h2 className="mb-2 mt-6 text-sm font-bold text-neutral-600">Lojas da rota</h2>
        <ul className="space-y-2">
          {stops.map((stop, index) => (
            <StopItem key={stop.id} stop={stop} number={index + 1} />
          ))}
        </ul>
      </div>
    </section>
  );
}

function CurrentStop({
  tripId,
  stop,
  position,
  arrived,
  started,
  color,
}: {
  tripId: string;
  stop: DayStop;
  position: number;
  arrived: boolean;
  started: boolean;
  color: string;
}) {
  const minutes = arrived && stop.arrived_at ? minutesSince(stop.arrived_at) : null;
  return (
    <div className="mt-5 rounded-2xl border-2 bg-white p-4" style={{ borderColor: ORANGE }}>
      <span className="inline-block rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wide" style={{ backgroundColor: "#fde8d3", color: "#9a4a0a" }}>
        {arrived ? "Na loja" : "Próxima"} · {position}ª parada
      </span>
      <h2 className="mt-3 text-2xl font-extrabold leading-tight" style={{ color: INK }}>
        {stop.name}
      </h2>
      {stop.note && <p className="mt-1 text-sm text-neutral-500">{stop.note}</p>}

      {arrived && stop.arrived_at && (
        <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-bold text-emerald-800">
          Check-in às {formatClock(stop.arrived_at)}
          {minutes !== null && ` · há ${formatMinutes(minutes)}`}
        </p>
      )}

      <div className="mt-4">
        {arrived ? (
          <>
            <LocatedButton kind="confirm" stopId={stop.id} className="uppercase" style={{ backgroundColor: ORANGE, color: INK }}>
              Confirmar entrega
            </LocatedButton>
            <p className="mt-2 text-center text-xs text-neutral-400">Toque ao sair da loja.</p>
          </>
        ) : !started ? (
          <>
            <p className="mb-3 rounded-xl bg-neutral-50 px-3 py-2.5 text-sm font-semibold text-neutral-700">
              Saída: Fábrica Osório <span className="text-neutral-400">→</span> {stop.name}
            </p>
            <LocatedButton kind="start" tripId={tripId} className="uppercase text-white" style={{ backgroundColor: color }}>
              Saí da Fábrica Osório
            </LocatedButton>
            <p className="mt-2 text-center text-xs text-neutral-400">
              Toque na hora em que sair da Fábrica Osório rumo à primeira loja. O app passa a enviar a sua localização enquanto estiver aberto.
            </p>
          </>
        ) : (
          <>
            <LocatedButton kind="checkin" stopId={stop.id} className="text-white" style={{ backgroundColor: color }}>
              Fazer check-in
            </LocatedButton>
            <p className="mt-2 text-center text-xs text-neutral-400">Toque ao chegar na loja.</p>
          </>
        )}
      </div>
    </div>
  );
}

function StopItem({ stop, number }: { stop: DayStop; number: number }) {
  const done = stop.status === "done";
  const skipped = stop.status === "skipped";
  const here = stop.status === "arrived";
  const right = done
    ? stop.done_at
      ? formatClock(stop.done_at)
      : ""
    : skipped
      ? "Pulada"
      : here
        ? stop.arrived_at
          ? `na loja ${formatClock(stop.arrived_at)}`
          : "na loja"
        : "Pendente";
  return (
    <li className={`flex items-center gap-3 rounded-xl bg-white px-4 py-3 ${skipped ? "opacity-60" : ""}`}>
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
          done ? "bg-blue-100 text-[#14284b]" : here ? "bg-emerald-100 text-emerald-700" : "border-2 border-neutral-300 text-neutral-500"
        }`}
      >
        {done ? <Check className="h-4 w-4" /> : number}
      </span>
      <span className={`min-w-0 flex-1 truncate text-[15px] ${skipped ? "line-through" : ""}`}>{stop.name}</span>
      <span className={`shrink-0 text-xs ${here ? "font-bold text-emerald-700" : "text-neutral-500"}`}>{right}</span>
    </li>
  );
}

/** Minutos desde um instante (a tela renderiza no servidor a cada atualização). */
function minutesSince(iso: string): number {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
}
