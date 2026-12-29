import { describe, expect, it } from "vitest";
import { shouldAlertLate } from "@/lib/compras/purchases";

const seen = JSON.stringify({ day: "2026-12-30", ids: ["a", "b"] });

describe("shouldAlertLate", () => {
  it("sem atraso não avisa", () => {
    expect(shouldAlertLate(null, "2026-12-30", [])).toBe(false);
  });

  it("avisa quem ainda não fechou", () => {
    expect(shouldAlertLate(null, "2026-12-30", ["a"])).toBe(true);
    expect(shouldAlertLate("lixo", "2026-12-30", ["a"])).toBe(true);
  });

  it("fechado, não repete no mesmo dia, mesmo que um item tenha chegado", () => {
    expect(shouldAlertLate(seen, "2026-12-30", ["a", "b"])).toBe(false);
    expect(shouldAlertLate(seen, "2026-12-30", ["b"])).toBe(false);
  });

  it("volta no dia seguinte e quando outro item atrasa", () => {
    expect(shouldAlertLate(seen, "2026-12-31", ["a"])).toBe(true);
    expect(shouldAlertLate(seen, "2026-12-30", ["a", "c"])).toBe(true);
  });
});
