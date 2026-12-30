import { describe, expect, it } from "vitest";
import { buildGroups, cookChillKeys, toEntries, type InitialEntry } from "./schedule-groups";

const entry = (store_id: string, position: number, extra: Partial<InitialEntry> = {}): InitialEntry => ({
  store_id,
  weekday: "monday",
  period: "morning",
  position,
  cook_chill: false,
  ...extra,
});
const nameOf = (id: string) => id;

describe("grade por carro (Todas as marcas)", () => {
  const entries = [
    entry("jovita", 0, { car: 1, car_position: 0 }),
    entry("eusebio", 1, { car: 1, car_position: 1 }),
    entry("ufc", 2, { car: 2, car_position: 0 }),
    entry("nova", 0, { car: 1, car_position: null, cook_chill: true }),
  ];

  it("separa por carro, na ordem do carro, e quem ainda não tem ordem fica no fim", () => {
    const groups = buildGroups(entries, true, nameOf);
    expect(groups[1].monday.morning).toEqual(["jovita", "eusebio", "nova"]);
    expect(groups[2].monday.morning).toEqual(["ufc"]);
  });

  it("grava o carro e a ordem, com a posição corrida entre os dois carros", () => {
    const saved = toEntries(buildGroups(entries, true, nameOf), true, cookChillKeys(entries));
    expect(saved.map((e) => [e.store_id, e.car, e.car_position, e.position, e.cook_chill])).toEqual([
      ["jovita", 1, 0, 0, false],
      ["eusebio", 1, 1, 1, false],
      ["nova", 1, 2, 2, true],
      ["ufc", 2, 0, 3, false],
    ]);
  });
});

describe("grade de uma marca", () => {
  it("junta tudo numa grade só e não manda carro, para salvar não mexer nele", () => {
    const entries = [entry("b", 1, { car: 2, car_position: 0 }), entry("a", 0, { car: 1, car_position: 5 })];
    const groups = buildGroups(entries, false, nameOf);
    expect(groups[1].monday.morning).toEqual(["a", "b"]);
    for (const saved of toEntries(groups, false, new Set())) {
      expect(saved).not.toHaveProperty("car");
      expect(saved).not.toHaveProperty("car_position");
    }
  });
});
