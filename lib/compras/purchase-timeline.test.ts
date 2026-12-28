import { describe, expect, it } from "vitest";
import { purchaseTimelines } from "@/lib/compras/purchase-timeline";

const cycle = (startedAt: string, legacy = false) => ({ startedAt, startedBy: "Jessyca", legacy });
const batch = (finalizedAt: string) => ({ finalizedAt, by: "Jessyca" });

describe("purchaseTimelines", () => {
  it("liga cada envio à compra iniciada antes dele", () => {
    const lines = purchaseTimelines(
      [cycle("2026-12-28T13:33:00+00:00"), cycle("2026-12-21T19:38:00+00:00")],
      [batch("2026-12-23T19:43:00+00:00"), batch("2026-12-21T20:41:00+00:00"), batch("2026-12-28T17:44:00+00:00")]
    );
    expect(lines.map((l) => [l.startedAt?.slice(0, 10), l.sent.map((s) => s.finalizedAt.slice(0, 10))])).toEqual([
      ["2026-12-21", ["2026-12-21", "2026-12-23"]],
      ["2026-12-28", ["2026-12-28"]],
    ]);
  });

  it("sem compra iniciada (ou antiga), mostra só o envio", () => {
    expect(purchaseTimelines([cycle("2026-12-20T10:00:00+00:00", true)], [batch("2026-12-21T10:00:00+00:00")])).toEqual([
      { startedAt: null, startedBy: null, sent: [batch("2026-12-21T10:00:00+00:00")] },
    ]);
  });
});
