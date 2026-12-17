import { formatTotal, type Timeline } from "@/lib/logistics/timeline";

const COLORS = { store: "#34b88a", travel: "#5b86e0" } as const;
const LABELS = { store: "Na loja", travel: "A caminho" } as const;

const clock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * Linha do tempo discreta do motorista no dia (como o ponto do Sesame): as horas em cima, uma barra fina com os
 * trechos "na loja" e "a caminho" e o tempo total à esquerda. O trecho em andamento pisca de leve.
 */
export function TripTimeline({ timeline }: { timeline: Timeline }) {
  const { axisStart, axisEnd, segments, totalMinutes, positionAt, live } = timeline;
  const span = axisEnd - axisStart;
  const pct = (minute: number) => ((minute - axisStart) / span) * 100;
  const step = span <= 480 ? 60 : 120;
  const ticks: number[] = [];
  for (let m = Math.ceil(axisStart / step) * step; m <= axisEnd; m += step) ticks.push(m);
  const showPosition = positionAt !== null && positionAt >= axisStart && positionAt <= axisEnd;

  return (
    <div className="grid grid-cols-[4.25rem_1fr] items-end gap-3 px-5 pb-3.5" aria-label="Linha do tempo do dia">
      <p className="pb-px text-xs font-medium tabular-nums text-neutral-500" title="Tempo total desde a saída">
        {formatTotal(totalMinutes)}
      </p>
      <div>
        <div className="relative mb-1 h-3 text-[10px] leading-3 text-neutral-400">
          {ticks.map((m) => (
            <span key={m} className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${pct(m)}%` }}>
              {Math.floor(m / 60)}:00
            </span>
          ))}
        </div>
        <div className="relative h-2 rounded-full bg-neutral-100">
          {segments.map((s, i) => (
            <span
              key={i}
              title={`${LABELS[s.kind]} · ${clock(s.start)} – ${clock(s.end)} (${formatTotal(Math.max(0, s.end - s.start))})${s.live ? " · agora" : ""}`}
              className={`absolute inset-y-0 rounded-full ${s.live ? "animate-pulse" : ""}`}
              style={{ left: `${pct(s.start)}%`, width: `${Math.max(0.7, pct(s.end) - pct(s.start))}%`, backgroundColor: COLORS[s.kind] }}
            />
          ))}
          {showPosition && (
            <span
              title={`Última posição do celular · ${clock(positionAt as number)}`}
              className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-neutral-700 shadow"
              style={{ left: `${pct(positionAt as number)}%` }}
            />
          )}
        </div>
        <div className="mt-1 flex items-center gap-3 text-[10px] text-neutral-400">
          {(["store", "travel"] as const).map((kind) => (
            <span key={kind} className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: COLORS[kind] }} />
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
