import { describe, expect, it } from "vitest";
import { buildHistory } from "./history";

const at = (d: string, hhmmUtc: string) => `${d}T${hhmmUtc}:00.000Z`;
const stop = (id: string, tripId: string, position: number, over: Record<string, unknown> = {}) => ({
  id, tripId, storeId: "s", label: `Loja ${id}`, position, status: "done" as const, arrivedAt: null, doneAt: null, note: null, lat: null, lng: null, ...over,
});
const trip = (id: string, date: string, over: Record<string, unknown> = {}) => ({ id, date, driverId: "d1", vehicleId: null, startedAt: at(date, "10:00"), ...over });

describe("buildHistory", () => {
  const trips = [trip("t1", "2026-12-16"), trip("t2", "2026-12-15"), trip("t3", "2026-12-14", { startedAt: null }), trip("t4", "2026-12-20")];
  const stops = [
    stop("a", "t1", 0, { arrivedAt: at("2026-12-16", "11:00"), doneAt: at("2026-12-16", "11:20") }),
    stop("b", "t1", 1, { arrivedAt: at("2026-12-16", "11:50"), doneAt: at("2026-12-16", "12:00"), note: "porta dos fundos" }),
    stop("c", "t1", 2, { status: "skipped" }),
    stop("d", "t2", 0, { arrivedAt: at("2026-12-15", "11:00"), doneAt: at("2026-12-15", "11:05") }),
    stop("e", "t3", 0, { status: "pending" }),
    stop("f", "t4", 0, { status: "pending" }),
  ];
  const days = buildHistory({ trips, stops, tripNames: new Map([["t1", "Rota Empório do Pão"]]), today: "2026-12-17" });

  it("só dias já executados, mais recente primeiro (sem rota parada e sem dia futuro)", () => {
    expect(days.map((d) => d.date)).toEqual(["2026-12-16", "2026-12-15"]);
  });

  it("totais do dia e da rota", () => {
    const day = days[0];
    expect(day).toMatchObject({ deliveries: 2, skipped: 1, planned: 3, driverIds: ["d1"] });
    expect(day.trips[0]).toMatchObject({ name: "Rota Empório do Pão", done: 2, skipped: 1, pending: 0 });
    expect(day.trips[0].finishedAt).toBe(at("2026-12-16", "12:00"));
  });

  it("tempo na loja, deslocamento da parada anterior e observação", () => {
    const [a, b] = days[0].trips[0].stops;
    expect(a.stayMinutes).toBe(20);
    expect(a.travelFromPrevious).toBeNull();
    expect(b.travelFromPrevious).toBe(30);
    expect(b.note).toBe("porta dos fundos");
  });
});
