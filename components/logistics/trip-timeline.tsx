import { formatTotal, type Timeline } from "@/lib/logistics/timeline";

const LABELS = { store: "Na loja", travel: "A caminho" } as const;

const clock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** O que o trecho diz ao passar o mouse: em qual loja ele estava, ou de onde e para onde ia. */
function describe(s: { kind: "store" | "travel"; place: string | null }, first: boolean): string {
  if (s.kind === "store") return s.place ? `Na loja: ${s.place}` : "Na loja";
  if (first) return s.place ? `Fábrica Osório → ${s.place}` : "Fábrica Osório → 1ª loja";
  return s.place ? `A caminho de ${s.place}` : "A caminho";
}

/**
 * Linha do tempo discreta do motorista no dia (como o ponto do Sesame): uma barra fina com os
 * trechos "na loja" e "a caminho" começando na saída do motorista, as horas embaixo e o tempo total na legenda. Fica no cabeçalho do motorista, no lugar da barra de progresso, nas cores do boneco dele. O trecho em andamento pisca de leve.
 */
export function TripTimeline({ timeline, colors }: { timeline: Timeline; colors: { travel: string; store: string } }) {
  const { axisStart, axisEnd, segments, totalMinutes, positionAt, live } = timeline;
  const span = axisEnd - axisStart;
  const pct = (minute: number) => ((minute - axisStart) / span) * 100;
  const step = span <= 480 ? 60 : 120;
  const ticks: number[] = [];
  // a primeira marca é a hora da saída da Fábrica Osório; as horas cheias só entram se couberem sem encostar nela
  for (let m = Math.ceil(axisStart / step) * step; m <= axisEnd; m += step) if (pct(m) >= 16) ticks.push(m);
  const showPosition = positionAt !== null && positionAt >= axisStart && positionAt <= axisEnd;

  return (
    <div className="mt-3" aria-label="Linha do tempo do dia">
      <div>
        <div className="relative h-2 rounded-full bg-neutral-100">
          {/* trechos emendados, sem pontas arredondadas entre eles; só as pontas da fita são redondas */}
          <div className="absolute inset-0 overflow-hidden rounded-full">
          {segments.map((s, i) => (
            <span
              key={i}
              title={`${describe(s, i === 0)} · ${clock(s.start)} – ${clock(s.end)} (${formatTotal(Math.max(0, s.end - s.start))})${s.live ? " · agora" : ""}`}
              className={`absolute inset-y-0 ${s.live ? "animate-pulse" : ""}`}
              style={{ left: `${pct(s.start)}%`, width: `${Math.max(0.7, pct(s.end) - pct(s.start))}%`, backgroundColor: colors[s.kind] }}
            />
          ))}
          </div>
          {showPosition && (
            <span
              title={`Última posição do celular · ${clock(positionAt as number)}`}
              className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-neutral-700 shadow"
              style={{ left: `${pct(positionAt as number)}%` }}
            />
          )}
        </div>
        <div className="relative mt-1.5 h-3 text-[10px] leading-3 text-neutral-400">
          <span className="absolute left-0 font-semibold tabular-nums text-neutral-600" title="Saída da Fábrica Osório">
            {clock(axisStart)}
            <span className="ml-1 hidden font-normal text-neutral-400 sm:inline">Fábrica Osório</span>
          </span>
          {ticks.map((m) => (
            <span key={m} className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${pct(m)}%` }}>
              {Math.floor(m / 60)}:00
            </span>
          ))}
        </div>
        <div className="mt-1.5 flex items-center gap-3 text-[10px] text-neutral-400">
          <span className="font-medium tabular-nums text-neutral-500" title="Tempo total desde a saída">
            {formatTotal(totalMinutes)}
          </span>
          {(["store", "travel"] as const).map((kind) => (
            <span key={kind} className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: colors[kind] }} />
              {LABELS[kind]}
            </span>
          ))}
          {showPosition && <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-neutral-700" />Último sinal</span>}
          {live && <span className="ml-auto text-emerald-600">ao vivo</span>}
        </div>
      </div>
    </div>
  );
}
