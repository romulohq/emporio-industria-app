import { describe, expect, it } from "vitest";
import { isWholeUnit } from "@/lib/validations/stock-report";

describe("isWholeUnit", () => {
  it("pacote só se conta inteiro", () => {
    for (const unit of ["pct", "PCT", " pct ", "pacote", "pacotes"]) expect(isWholeUnit(unit)).toBe(true);
  });
  it("kg, und e as outras medidas seguem aceitando o que já aceitavam", () => {
    for (const unit of ["kg", "und", "L", "cx", "g"]) expect(isWholeUnit(unit)).toBe(false);
  });
});
