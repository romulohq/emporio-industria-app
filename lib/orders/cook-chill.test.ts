import { describe, expect, it } from "vitest";
import { nextCookChillDelivery, storeReceivesCookChill } from "@/lib/orders/cook-chill";

const days = (cc: string[], all = ["monday", "wednesday", "friday"]) =>
  all.map((weekday) => ({ weekday: weekday as never, cook_chill: cc.includes(weekday) }));

describe("storeReceivesCookChill", () => {
  it("recebe só nas entregas marcadas", () => {
    const d = days(["monday"]);
    expect(storeReceivesCookChill(d, "monday")).toBe(true);
    expect(storeReceivesCookChill(d, "wednesday")).toBe(false);
    expect(storeReceivesCookChill(d, "friday")).toBe(false);
  });
  it("loja sem nenhuma marcação continua recebendo em todas", () => {
    expect(storeReceivesCookChill(days([]), "wednesday")).toBe(true);
  });
  it("sem entrega definida não bloqueia", () => {
    expect(storeReceivesCookChill(days(["monday"]), null)).toBe(true);
  });
});

describe("nextCookChillDelivery", () => {
  it("acha a próxima entrega marcada", () => {
    // quinta 2026-12-10 → a próxima entrega com Cook & Chill (segunda) é 14/12
    const next = nextCookChillDelivery(days(["monday"]), new Date("2026-12-10T15:00:00-03:00"));
    expect(next).toEqual({ date: "2026-12-14", weekday: "monday" });
  });
  it("null quando nada marcado", () => {
    expect(nextCookChillDelivery(days([]))).toBeNull();
  });
});
