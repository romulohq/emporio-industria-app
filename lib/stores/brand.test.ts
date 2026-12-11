import { describe, expect, it } from "vitest";
import { storeBrandOf, storeFitsRoute } from "./brand";

describe("marca da loja", () => {
  it("EC é café e o resto é pão", () => {
    expect(storeBrandOf("EC Oto Aldeota")).toBe("cafe");
    expect(storeBrandOf("ec UFC")).toBe("cafe");
    expect(storeBrandOf("EDP Beni")).toBe("pao");
    expect(storeBrandOf("ECO Mercado")).toBe("pao");
    expect(storeBrandOf("Rui Barbosa")).toBe("pao");
  });

  it("rota com marca só aceita a própria marca", () => {
    expect(storeFitsRoute("EC UFC", "cafe")).toBe(true);
    expect(storeFitsRoute("EDP Beni", "cafe")).toBe(false);
    expect(storeFitsRoute("EDP Beni", "pao")).toBe(true);
    expect(storeFitsRoute("EC UFC", "pao")).toBe(false);
    expect(storeFitsRoute("EDPX Beni", "pao")).toBe(false);
    expect(storeFitsRoute("Qualquer", null)).toBe(true);
  });
});
