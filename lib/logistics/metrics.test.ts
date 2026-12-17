import { describe, expect, it } from "vitest";
import { computeReport, stayMinutes, travelMinutes, tripMinutes, type MetricStop, type MetricTrip } from "./metrics";

// 14:00 UTC = 11:00 em Fortaleza
const at = (hhmmUtc: string) => `2026-12-16T${hhmmUtc}:00.000Z`;
const stop = (over: Partial<MetricStop>): MetricStop => ({
  tripId: "t1", storeId: "s1", label: "Loja", position: 0, status: "done", arrivedAt: null, doneAt: null, ...over,
});
const trip = (over: Partial<MetricTrip> = {}): MetricTrip => ({ id: "t1", date: "2026-12-16", driverId: "d1", vehicleId: "v1", startedAt: at("13:00"), ...over });

describe("tempos", () => {
  it("tempo na loja: chegada → conclusão, só se foi medido", () => {
    expect(stayMinutes(stop({ arrivedAt: at("14:00"), doneAt: at("14:20") }))).toBe(20);
    expect(stayMinutes(stop({ arrivedAt: at("14:00"), doneAt: at("14:00") }))).toBeNull(); // marcou tudo junto
    expect(stayMinutes(stop({ arrivedAt: at("14:00"), doneAt: at("19:00") }))).toBeNull(); // esqueceu aberto
    expect(stayMinutes(stop({ status: "skipped", arrivedAt: at("14:00"), doneAt: at("14:20") }))).toBeNull();
  });

  it("deslocamento: da conclusão de uma loja à chegada na próxima, na ordem de chegada", () => {
    const stops = [
      stop({ position: 1, arrivedAt: at("14:40"), doneAt: at("14:50") }),
      stop({ position: 0, arrivedAt: at("14:00"), doneAt: at("14:20") }),
      stop({ position: 2, arrivedAt: at("15:05"), doneAt: at("15:05") }),
    ];
    expect(travelMinutes(stops)).toEqual([20, 15]);
  });

  it("deslocamento ignora pausas longas e marcações coladas", () => {
    const stops = [
      stop({ arrivedAt: at("14:00"), doneAt: at("14:10") }),
      stop({ arrivedAt: at("14:10"), doneAt: at("14:20") }), // colada (0 min)
      stop({ arrivedAt: at("20:00"), doneAt: at("20:10") }), // pausa de 5h
    ];
    expect(travelMinutes(stops)).toEqual([]);
  });

  it("duração da viagem: saída → última conclusão, só se plausível", () => {
    const stops = [stop({ arrivedAt: at("14:00"), doneAt: at("14:30") }), stop({ arrivedAt: at("15:00"), doneAt: at("16:00") })];
    expect(tripMinutes(trip(), stops)).toBe(180);
    expect(tripMinutes(trip({ startedAt: at("15:59") }), stops)).toBeNull(); // 1 min: marcado em lote
    expect(tripMinutes(trip(), [stop({ status: "pending" })])).toBeNull();
  });
});

describe("computeReport", () => {
  const trips = [trip(), trip({ id: "t2", date: "2026-12-15", driverId: "d2", vehicleId: null })];
  const stops = [
    stop({ position: 0, storeId: "a", label: "A", arrivedAt: at("14:00"), doneAt: at("14:30") }),
    stop({ position: 1, storeId: "b", label: "B", arrivedAt: at("15:00"), doneAt: at("15:10") }),
    stop({ position: 2, storeId: null, label: "Avulsa", status: "skipped" }),
    stop({ tripId: "t2", storeId: "a", label: "A", arrivedAt: "2026-12-15T14:00:00.000Z", doneAt: "2026-12-15T14:10:00.000Z" }),
  ];
  const report = computeReport({ trips, stops, from: "2026-12-14", to: "2026-12-16", today: "2026-12-17" });

  it("totais e taxa de conclusão", () => {
    expect(report.trips).toBe(2);
    expect(report.deliveries).toBe(3);
    expect(report.storeDeliveries).toBe(3);
    expect(report.skipped).toBe(1);
    expect(report.completionRate).toBe(75);
    expect(report.stopsPerTrip).toBe(2);
  });

  it("médias de tempo na loja e por loja", () => {
    expect(report.stay.count).toBe(3);
    expect(report.stay.average).toBeCloseTo((30 + 10 + 10) / 3);
    const a = report.byStore.find((s) => s.storeId === "a");
    expect(a?.visits).toBe(2);
    expect(a?.stay.average).toBe(20);
  });

  it("série por dia inclui dias sem entrega e acha o dia mais movimentado", () => {
    expect(report.byDay.map((d) => [d.date, d.deliveries])).toEqual([["2026-12-14", 0], ["2026-12-15", 1], ["2026-12-16", 2]]);
    expect(report.busiestDay?.date).toBe("2026-12-16");
    expect(report.byMonth).toEqual([{ month: "2026-12", deliveries: 3, trips: 2 }]);
  });

  it("por motorista, ordenado por entregas", () => {
    expect(report.byDriver.map((d) => [d.driverId, d.deliveries])).toEqual([["d1", 2], ["d2", 1]]);
    expect(report.byDriver[0].skipped).toBe(1);
    expect(report.byDriver[0].distinctStores).toBe(2);
  });

  it("chegadas por hora no horário de Fortaleza (UTC-3)", () => {
    expect(report.byHour.find((h) => h.hour === 11)?.arrivals).toBe(2);
    expect(report.byHour.find((h) => h.hour === 12)?.arrivals).toBe(1);
  });
});
