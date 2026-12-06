import { describe, expect, it } from "vitest";
import { orderFixedStops, swapWithNeighbour, tripProgress, tripState } from "@/lib/logistics/stops";
import type { LogisticsStopStatus } from "@/lib/types/database.types";

const stop = (id: string, position: number, status: LogisticsStopStatus = "pending") => ({ id, position, status, arrived_at: null });

describe("pré-montagem da rota do dia", () => {
  it("manhã antes da tarde e, dentro do turno, pela posição da rota fixa", () => {
    const ordered = orderFixedStops([
      { store_id: "c", name: "C", period: "afternoon", position: 0 },
      { store_id: "b", name: "B", period: "morning", position: 1 },
      { store_id: "a", name: "A", period: "morning", position: 0 },
    ]);
    expect(ordered.map((s) => s.store_id)).toEqual(["a", "b", "c"]);
  });

  it("não altera a lista recebida", () => {
    const input = [
      { store_id: "b", name: "B", period: "morning" as const, position: 1 },
      { store_id: "a", name: "A", period: "morning" as const, position: 0 },
    ];
    orderFixedStops(input);
    expect(input[0].store_id).toBe("b");
  });
});

describe("onde está o motorista", () => {
  it("sem paradas", () => {
    expect(tripState([])).toEqual({ kind: "empty" });
  });

  it("nada marcado: ainda não saiu, e a primeira parada é a próxima", () => {
    const state = tripState([stop("b", 1), stop("a", 0)]);
    expect(state).toMatchObject({ kind: "not_started", next: { id: "a" } });
  });

  it("chegou numa loja: está nela", () => {
    const state = tripState([stop("a", 0, "done"), stop("b", 1, "arrived"), stop("c", 2)]);
    expect(state).toMatchObject({ kind: "at_store", stop: { id: "b" } });
  });

  it("já resolveu alguma e nenhuma está aberta: a caminho da próxima pendente (pular conta como resolvida)", () => {
    const state = tripState([stop("a", 0, "skipped"), stop("b", 1), stop("c", 2)]);
    expect(state).toMatchObject({ kind: "on_the_way", next: { id: "b" } });
  });

  it("tudo resolvido: rota concluída", () => {
    expect(tripState([stop("a", 0, "done"), stop("b", 1, "skipped")])).toEqual({ kind: "finished" });
  });
});

describe("andamento", () => {
  it("conta feitas e puladas", () => {
    expect(tripProgress([stop("a", 0, "done"), stop("b", 1, "skipped"), stop("c", 2, "arrived"), stop("d", 3)])).toEqual({ resolved: 2, total: 4 });
  });
});

describe("mudar a ordem", () => {
  const stops = [stop("a", 0), stop("b", 1), stop("c", 2)];

  it("sobe e desce trocando com a vizinha", () => {
    expect(swapWithNeighbour(stops, "b", "up")).toEqual([
      { id: "b", position: 0 },
      { id: "a", position: 1 },
    ]);
    expect(swapWithNeighbour(stops, "b", "down")).toEqual([
      { id: "b", position: 2 },
      { id: "c", position: 1 },
    ]);
  });

  it("na ponta não há o que trocar", () => {
    expect(swapWithNeighbour(stops, "a", "up")).toBeNull();
    expect(swapWithNeighbour(stops, "c", "down")).toBeNull();
    expect(swapWithNeighbour(stops, "x", "down")).toBeNull();
  });

  it("posições repetidas ainda trocam de lugar", () => {
    const result = swapWithNeighbour([stop("a", 0), stop("b", 0)], "b", "up");
    expect(result).toEqual([
      { id: "b", position: 0 },
      { id: "a", position: 1 },
    ]);
  });
});
