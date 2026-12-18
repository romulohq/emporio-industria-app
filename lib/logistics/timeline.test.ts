import { describe, expect, it } from "vitest";
import { buildTimeline, formatTotal, minuteOfDay } from "./timeline";

// 13:00 UTC = 10:00 em Fortaleza
const at = (hhmmUtc: string) => `2026-12-17T${hhmmUtc}:00.000Z`;
const now = (hhmmUtc: string) => new Date(at(hhmmUtc)).getTime();
const done = (a: string, d: string) => ({ status: "done" as const, arrived_at: at(a), done_at: at(d) });
const pending = { status: "pending" as const, arrived_at: null, done_at: null };

describe("minuteOfDay", () => {
  it("usa o horário de Fortaleza (UTC-3)", () => {
    expect(minuteOfDay(now("13:30"))).toBe(10 * 60 + 30);
  });
});

describe("buildTimeline", () => {
  it("sem saída e sem chegada não há linha do tempo", () => {
    expect(buildTimeline({ startedAt: null, stops: [pending], nowMs: now("15:00"), positionAt: null })).toBeNull();
  });

  it("alterna a caminho e na loja, e termina a caminho da próxima enquanto há sinal", () => {
    const t = buildTimeline({
      startedAt: at("12:00"), // 09:00
      stops: [done("13:00", "13:30"), pending],
      nowMs: now("14:00"),
      positionAt: at("13:50"),
    })!;
    expect(t.segments.map((s) => [s.kind, s.start / 60, s.end / 60, s.live])).toEqual([
      ["travel", 9, 10, false],
      ["store", 10, 10.5, false],
      ["travel", 10.5, 11, true],
    ]);
    expect(t.live).toBe(true);
    expect(t.totalMinutes).toBe(120);
    expect(t.axisStart).toBe(9 * 60); // começa na saída, sem horas vazias antes
    expect(t.axisEnd).toBe(15 * 60);
  });

  it("cada trecho diz a loja: onde ele estava e para onde ia", () => {
    const t = buildTimeline({
      startedAt: at("12:00"),
      stops: [{ ...done("13:00", "13:30"), name: "EDP Kennedy" }, { ...pending, name: "EDP Guará" }],
      nowMs: now("14:00"),
      positionAt: at("13:50"),
    })!;
    expect(t.segments.map((s) => [s.kind, s.place])).toEqual([
      ["travel", "EDP Kennedy"],
      ["store", "EDP Kennedy"],
      ["travel", "EDP Guará"],
    ]);
  });

  it("na loja agora: o trecho aberto cresce até agora", () => {
    const t = buildTimeline({ startedAt: at("12:00"), stops: [{ status: "arrived", arrived_at: at("13:00"), done_at: null }], nowMs: now("13:20"), positionAt: null })!;
    expect(t.segments.at(-1)).toMatchObject({ kind: "store", start: 600, end: 620, live: true });
  });

  it("sem sinal do celular, o a caminho para na última posição", () => {
    const t = buildTimeline({ startedAt: at("12:00"), stops: [done("13:00", "13:30"), pending], nowMs: now("18:00"), positionAt: at("14:00") })!;
    expect(t.live).toBe(false);
    const last = t.segments.at(-1)!;
    expect(last.kind).toBe("travel");
    expect(last.end).toBe(11 * 60);
  });

  it("rota concluída: não tem trecho ao vivo", () => {
    const t = buildTimeline({ startedAt: at("12:00"), stops: [done("13:00", "13:30")], nowMs: now("20:00"), positionAt: null })!;
    expect(t.live).toBe(false);
    expect(t.totalMinutes).toBe(90);
  });
});

describe("formatTotal", () => {
  it("formata horas e minutos", () => {
    expect(formatTotal(536)).toBe("8h 56min");
    expect(formatTotal(45)).toBe("45min");
    expect(formatTotal(125)).toBe("2h 05min");
  });
});
