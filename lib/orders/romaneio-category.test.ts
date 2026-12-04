import { describe, expect, it } from "vitest";
import { osorioCategoryOf, osorioCategoryRank } from "@/lib/orders/romaneio-category";

describe("categorias do romaneio da Osório", () => {
  it("salgados e folheados ficam juntos em SALGADOS", () => {
    expect(osorioCategoryOf("Salgados", "COXINHA DE FRANGO")).toBe("SALGADOS");
    expect(osorioCategoryOf("Folheados", "CROISSAINT")).toBe("SALGADOS");
  });

  it("o setor Pães vira PÃES", () => {
    expect(osorioCategoryOf("Pães", "PÃO SOVADO (pct 150 und/)")).toBe("PÃES");
  });

  it("na Cozinha, carnes, aves e peixes são PROTEÍNAS", () => {
    for (const name of ["BIFE DE CARNE", "COXA E SOBRECOXA", "CUPIM", "FILÉ DE FRANGO GRELHADO", "FRICASSÊ DE FRANGO", "LINGUIÇA TOSCANA", "PEIXE EMPANADO", "STROGONOFFE DE FRANGO", "BOLINHA DE PEIXE"]) {
      expect(osorioCategoryOf("Cozinha", name)).toBe("PROTEÍNAS");
    }
  });

  it("na Cozinha, molhos, patês, caldos, sopas, purê e recheios vão para MOLHOS, SOPAS E OUTROS", () => {
    for (const name of ["MOLHO BRANCO", "PATÊ DE ALHO CX (24 UND)", "CALDO DE CARNE MOÍDA CX (12 UND)", "CANJA CX (12 UND)", "SOPA DE PEIXE CX (12 UND)", "PURÊ DE BATATA", "RECHEIO DE FRANGO"]) {
      expect(osorioCategoryOf("Cozinha", name)).toBe("MOLHOS, SOPAS E OUTROS");
    }
  });

  it("outro setor cai em OUTROS, sempre no fim", () => {
    expect(osorioCategoryOf("Embalagens", "BOBINA")).toBe("OUTROS");
    expect(osorioCategoryRank("OUTROS")).toBeGreaterThan(osorioCategoryRank("MOLHOS, SOPAS E OUTROS"));
  });

  it("a ordem dos blocos é salgados, pães, proteínas e depois molhos e outros", () => {
    expect(["PROTEÍNAS", "SALGADOS", "MOLHOS, SOPAS E OUTROS", "PÃES"].sort((a, b) => osorioCategoryRank(a as never) - osorioCategoryRank(b as never))).toEqual([
      "SALGADOS",
      "PÃES",
      "PROTEÍNAS",
      "MOLHOS, SOPAS E OUTROS",
    ]);
  });
});
