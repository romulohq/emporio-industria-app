import { describe, expect, it } from "vitest";
import { agoLabel, distanceMeters, isValidPoint, mapsUrl, osmEmbedUrl } from "@/lib/logistics/geo";

describe("isValidPoint", () => {
  it("aceita coordenadas reais, com ou sem precisão", () => {
    expect(isValidPoint({ lat: -3.7319, lng: -38.5267 })).toBe(true);
    expect(isValidPoint({ lat: -3.7, lng: -38.5, accuracy: 12 })).toBe(true);
    expect(isValidPoint({ lat: -3.7, lng: -38.5, accuracy: null })).toBe(true);
  });
  it("recusa o que não é posição", () => {
    expect(isValidPoint(null)).toBe(false);
    expect(isValidPoint({ lat: 91, lng: 0 })).toBe(false);
    expect(isValidPoint({ lat: 0, lng: 181 })).toBe(false);
    expect(isValidPoint({ lat: "1", lng: 2 })).toBe(false);
    expect(isValidPoint({ lat: NaN, lng: 2 })).toBe(false);
    expect(isValidPoint({ lat: 1, lng: 2, accuracy: -5 })).toBe(false);
  });
});

describe("links de mapa", () => {
  it("monta o link do Google Maps", () => {
    expect(mapsUrl(-3.7319, -38.5267)).toBe("https://www.google.com/maps?q=-3.731900,-38.526700");
  });
  it("monta o mapa embutido com o alfinete no ponto", () => {
    const url = osmEmbedUrl(-3.7319, -38.5267);
    expect(url).toContain("marker=-3.731900,-38.526700");
    expect(url).toContain("bbox=-38.532700,-3.737900,-38.520700,-3.725900");
  });
});

describe("distanceMeters", () => {
  it("é zero no mesmo ponto e perto de 111 km por grau de latitude", () => {
    expect(distanceMeters({ lat: 1, lng: 1 }, { lat: 1, lng: 1 })).toBe(0);
    const km = distanceMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }) / 1000;
    expect(km).toBeGreaterThan(110.5);
    expect(km).toBeLessThan(111.9);
  });
});

describe("agoLabel", () => {
  it("fala em minutos e horas", () => {
    expect(agoLabel(0)).toBe("agora");
    expect(agoLabel(3)).toBe("há 3 min");
    expect(agoLabel(125)).toBe("há 2 h");
  });
});
