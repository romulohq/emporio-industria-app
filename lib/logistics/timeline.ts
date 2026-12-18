/**
 * Linha do tempo do motorista no dia (estilo ponto eletrônico): trechos "na loja" (chegada → conclusão) e
 * "a caminho" (saída ou conclusão anterior → chegada seguinte), mais o trecho que está acontecendo agora.
 * Tudo vem das marcações do motorista e da última posição que o celular mandou.
 */

export type TimelineStop = {
  status: "pending" | "arrived" | "done" | "skipped";
  arrived_at: string | null;
  done_at: string | null;
  /** nome da loja (ou da parada avulsa), para dizer onde o motorista estava */
  name?: string;
};

/** `place`: a loja onde ele estava (na loja) ou para onde ia (a caminho). */
export type TimelineSegment = { kind: "store" | "travel"; start: number; end: number; live: boolean; place: string | null };

export type Timeline = {
  segments: TimelineSegment[];
  /** Minutos do dia (horário de Fortaleza) onde o eixo começa (a saída do motorista) e termina (hora cheia). */
  axisStart: number;
  axisEnd: number;
  /** Do primeiro movimento até o último (ou até agora, se a rota está andando). */
  totalMinutes: number;
  live: boolean;
  /** Minuto do dia da última posição do celular (quando existe). */
  positionAt: number | null;
};

/** Depois de quanto tempo sem sinal do celular o trecho "a caminho" deixa de crescer com o relógio. */
export const SIGNAL_GRACE_MINUTES = 30;
/** Sem nenhuma posição, quanto tempo "a caminho" ainda cresce desde a última marcação. */
export const NO_SIGNAL_MAX_MINUTES = 180;

const TIME_ZONE = "America/Fortaleza";

/** Minutos desde 00:00, no horário de Fortaleza, de um instante. */
export function minuteOfDay(ms: number): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(new Date(ms))
    .split(":")
    .map(Number);
  return h * 60 + m;
}

export function buildTimeline(input: {
  startedAt: string | null;
  stops: TimelineStop[];
  nowMs: number;
  positionAt: string | null;
}): Timeline | null {
  const { nowMs } = input;
  const ms = (iso: string) => new Date(iso).getTime();
  const visited = input.stops.filter((s) => s.arrived_at).sort((a, b) => ms(a.arrived_at as string) - ms(b.arrived_at as string));
  if (!input.startedAt && visited.length === 0) return null;

  const raw: { kind: "store" | "travel"; start: number; end: number; live: boolean; place: string | null }[] = [];
  let cursor: number | null = input.startedAt ? ms(input.startedAt) : null;
  let openStore = false;

  for (const stop of visited) {
    const arrived = ms(stop.arrived_at as string);
    if (cursor !== null && arrived > cursor) raw.push({ kind: "travel", start: cursor, end: arrived, live: false, place: stop.name ?? null });
    if (stop.done_at) {
      raw.push({ kind: "store", start: arrived, end: Math.max(arrived, ms(stop.done_at)), live: false, place: stop.name ?? null });
      cursor = Math.max(arrived, ms(stop.done_at));
    } else {
      // chegou e ainda não concluiu: está na loja agora
      raw.push({ kind: "store", start: arrived, end: Math.max(arrived, nowMs), live: true, place: stop.name ?? null });
      cursor = null;
      openStore = true;
    }
  }

  const positionMs = input.positionAt ? ms(input.positionAt) : null;
  const remaining = input.stops.some((s) => s.status === "pending");
  let live = openStore;
  if (!openStore && cursor !== null && remaining) {
    // a caminho da próxima: cresce com o relógio enquanto o celular segue mandando posição (ou, sem posição, por um tempo)
    const hasSignal = positionMs !== null ? nowMs - positionMs <= SIGNAL_GRACE_MINUTES * 60000 : nowMs - cursor <= NO_SIGNAL_MAX_MINUTES * 60000;
    const end = hasSignal ? nowMs : Math.max(cursor, positionMs ?? cursor);
    if (end > cursor) raw.push({ kind: "travel", start: cursor, end, live: hasSignal, place: input.stops.find((s) => s.status === "pending")?.name ?? null });
    live = hasSignal;
  }

  if (raw.length === 0) return null;
  const first = Math.min(...raw.map((s) => s.start));
  const last = Math.max(...raw.map((s) => s.end));
  const startMin = minuteOfDay(first);
  const endMin = Math.min(1440, startMin + Math.round((last - first) / 60000));
  // o eixo começa na hora em que o motorista saiu, sem horas vazias antes dela
  const axisStart = startMin;
  const axisEnd = Math.min(1440, Math.max(axisStart + 6 * 60, Math.ceil(endMin / 60) * 60 + 60));

  return {
    segments: raw.map((s) => ({
      kind: s.kind,
      start: Math.min(1440, startMin + Math.round((s.start - first) / 60000)),
      end: Math.min(1440, startMin + Math.round((s.end - first) / 60000)),
      live: s.live,
      place: s.place,
    })),
    axisStart,
    axisEnd,
    totalMinutes: Math.max(0, Math.round((last - first) / 60000)),
    live,
    positionAt: positionMs === null ? null : minuteOfDay(positionMs),
  };
}

/** "8h 56min", "45min". */
export function formatTotal(minutes: number): string {
  if (minutes < 60) return `${minutes}min`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}min`;
}
