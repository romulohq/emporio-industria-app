import type { DeliveryPeriod, LogisticsStopStatus } from "@/lib/types/database.types";

/** Parada de uma viagem, como a lógica precisa dela. */
export type StopLike = { id: string; position: number; status: LogisticsStopStatus; arrived_at: string | null };

/** Uma parada da rota fixa de um dia (loja, turno e posição cadastrados em Rotas). */
export type FixedStop = { store_id: string; name: string; period: DeliveryPeriod; position: number };

const PERIOD_ORDER: Record<DeliveryPeriod, number> = { morning: 0, afternoon: 1 };

/** A pré-montagem do dia: manhã antes da tarde e, dentro do turno, a posição da rota fixa (nome desempata). */
export function orderFixedStops<T extends FixedStop>(stops: T[]): T[] {
  return [...stops].sort(
    (a, b) => PERIOD_ORDER[a.period] - PERIOD_ORDER[b.period] || a.position - b.position || a.name.localeCompare(b.name)
  );
}

export function byPosition<T extends { position: number }>(stops: T[]): T[] {
  return [...stops].sort((a, b) => a.position - b.position);
}

export type TripState<T extends StopLike> =
  | { kind: "empty" }
  | { kind: "not_started"; next: T }
  | { kind: "at_store"; stop: T }
  | { kind: "on_the_way"; next: T }
  | { kind: "finished" };

/**
 * Onde o motorista está, pelas paradas marcadas: numa loja (chegou e ainda não concluiu), a caminho da próxima,
 * ainda sem sair (nada marcado) ou com a rota concluída.
 */
export function tripState<T extends StopLike>(stops: T[]): TripState<T> {
  if (stops.length === 0) return { kind: "empty" };
  const ordered = byPosition(stops);
  const arrived = ordered.find((s) => s.status === "arrived");
  if (arrived) return { kind: "at_store", stop: arrived };
  const next = ordered.find((s) => s.status === "pending");
  if (!next) return { kind: "finished" };
  const started = ordered.some((s) => s.status === "done" || s.status === "skipped");
  return started ? { kind: "on_the_way", next } : { kind: "not_started", next };
}

/** Paradas já resolvidas (feitas ou puladas) e o total. */
export function tripProgress(stops: StopLike[]): { resolved: number; total: number } {
  return { resolved: stops.filter((s) => s.status === "done" || s.status === "skipped").length, total: stops.length };
}

/** Troca a parada com a vizinha de cima ou de baixo; devolve as duas posições novas (ou null se já está na ponta). */
export function swapWithNeighbour(
  stops: { id: string; position: number }[],
  stopId: string,
  direction: "up" | "down"
): { id: string; position: number }[] | null {
  const ordered = byPosition(stops);
  const index = ordered.findIndex((s) => s.id === stopId);
  const other = ordered[direction === "up" ? index - 1 : index + 1];
  if (index === -1 || !other) return null;
  const current = ordered[index];
  // posições iguais (não deveria acontecer) não trocariam nada: reescreve na ordem em que aparecem
  const a = current.position === other.position ? index : current.position;
  const b = current.position === other.position ? (direction === "up" ? index - 1 : index + 1) : other.position;
  return [
    { id: current.id, position: b },
    { id: other.id, position: a },
  ];
}
