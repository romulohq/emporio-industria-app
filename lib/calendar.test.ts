import { describe, expect, it } from "vitest";
import { formatNotePeriod, isISODate, monthGrid, noteCoversDate, notesOfMonth } from "@/lib/calendar";

describe("monthGrid", () => {
  it("fevereiro de 2026 começa num domingo e cabe em 4 semanas", () => {
    const grid = monthGrid(2026, 2);
    expect(grid).toHaveLength(4);
    expect(grid[0][0]).toEqual({ date: "2026-02-01", inMonth: true });
    expect(grid[3][6]).toEqual({ date: "2026-02-28", inMonth: true });
  });

  it("janeiro de 2026 começa numa quinta: completa com dias de dezembro e fevereiro", () => {
    const grid = monthGrid(2026, 1);
    expect(grid[0][0]).toEqual({ date: "2025-12-28", inMonth: false });
    expect(grid[0][4]).toEqual({ date: "2026-01-01", inMonth: true });
    expect(grid).toHaveLength(5);
    expect(grid[4][6]).toEqual({ date: "2026-01-31", inMonth: true });
    expect(grid.every((w) => w.length === 7)).toBe(true);
  });

  it("mês que ocupa 6 semanas (março de 2025 começa num sábado)", () => {
    const grid = monthGrid(2025, 3);
    expect(grid).toHaveLength(6);
    expect(grid[0][6]).toEqual({ date: "2025-03-01", inMonth: true });
    expect(grid[5][0]).toEqual({ date: "2025-03-30", inMonth: true });
  });
});

describe("marcações", () => {
  const note = { id: "1", start_date: "2026-02-05", end_date: "2026-02-10", text: "Férias", color: "amber" };

  it("cobre o período inteiro, inclusive os extremos", () => {
    expect(noteCoversDate(note, "2026-02-04")).toBe(false);
    expect(noteCoversDate(note, "2026-02-05")).toBe(true);
    expect(noteCoversDate(note, "2026-02-10")).toBe(true);
    expect(noteCoversDate(note, "2026-02-11")).toBe(false);
  });

  it("entra no mês em que começa, no em que termina e nos do meio", () => {
    const long = { ...note, start_date: "2026-01-28", end_date: "2026-03-02" };
    expect(notesOfMonth([long], 2026, 1)).toHaveLength(1);
    expect(notesOfMonth([long], 2026, 2)).toHaveLength(1);
    expect(notesOfMonth([long], 2026, 3)).toHaveLength(1);
    expect(notesOfMonth([long], 2026, 4)).toHaveLength(0);
    expect(notesOfMonth([long], 2025, 2)).toHaveLength(0);
  });

  it("formata o período", () => {
    expect(formatNotePeriod(note)).toBe("05/02 a 10/02");
    expect(formatNotePeriod({ start_date: "2026-02-05", end_date: "2026-02-05" })).toBe("05/02");
  });
});

describe("isISODate", () => {
  it("aceita só datas reais", () => {
    expect(isISODate("2026-02-28")).toBe(true);
    expect(isISODate("2026-02-30")).toBe(false);
    expect(isISODate("26-02-28")).toBe(false);
    expect(isISODate(null)).toBe(false);
  });
});
