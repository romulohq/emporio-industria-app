import { describe, expect, it } from "vitest";
import { formatAmount, parsePositive, referenceProportion, scaleLines } from "./calc";

describe("formatAmount", () => {
  it("passa para a unidade mais legível", () => {
    expect(formatAmount(1500, "g")).toEqual({ value: "1,5", unit: "kg" });
    expect(formatAmount(0.25, "kg")).toEqual({ value: "250", unit: "g" });
    expect(formatAmount(2500, "mL")).toEqual({ value: "2,5", unit: "L" });
    expect(formatAmount(0.4, "L")).toEqual({ value: "400", unit: "mL" });
  });
  it("mantém unidades que não são peso nem volume", () => {
    expect(formatAmount(3, "und")).toEqual({ value: "3", unit: "und" });
  });
});

describe("scaleLines", () => {
  it("multiplica a proporção pela quantidade a preparar", () => {
    const out = scaleLines([{ quantity: 0.2, unit: "kg" }, { quantity: 15, unit: "g" }], 80);
    expect(out.map((l) => l.total)).toEqual([16, 1200]);
  });
});

describe("referenceProportion", () => {
  const lines = [
    { rawMaterialId: "carne", quantity: 100, unit: "kg" },
    { rawMaterialId: "sal", quantity: 1.3, unit: "kg" },
    { rawMaterialId: "agua", quantity: 30.7, unit: "L" },
    { rawMaterialId: "oleo", quantity: 500, unit: "g" },
  ];
  it("divide o que a marinada rende (sem a carne) pela carne da ficha", () => {
    const r = referenceProportion(lines, "carne");
    expect(r?.baseKg).toBe(100);
    expect(r?.marinadeKg).toBe(32.5);
    expect(r?.perKg).toBe(0.325);
  });
  it("sem a carne na ficha (ou sem item base) não há sugestão", () => {
    expect(referenceProportion(lines, "frango")).toBeNull();
    expect(referenceProportion(lines, null)).toBeNull();
  });
});

describe("parsePositive", () => {
  it("lê números em português", () => {
    expect(parsePositive("0,5")).toBe(0.5);
    expect(parsePositive("1.250,5")).toBe(1250.5);
    expect(parsePositive("80")).toBe(80);
  });
  it("recusa vazio, zero e texto", () => {
    expect(parsePositive("")).toBeNull();
    expect(parsePositive("0")).toBeNull();
    expect(parsePositive("abc")).toBeNull();
  });
});
