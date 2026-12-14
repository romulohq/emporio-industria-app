import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};

function query(table: string) {
  let rows = [...(tables[table] ?? [])];
  const sorts: { col: string; asc: boolean }[] = [];
  let window: { from: number; to: number } | null = null;
  const builder = {
    select: () => builder,
    eq: (col: string, val: unknown) => ((rows = rows.filter((r) => r[col] === val)), builder),
    in: (col: string, vals: unknown[]) => ((rows = rows.filter((r) => vals.includes(r[col]))), builder),
    or: (expr: string) => {
      // only: delivery_date.is.null,delivery_date.lt.<date>
      const lt = expr.match(/delivery_date\.lt\.(\S+)$/)![1];
      rows = rows.filter((r) => r.delivery_date === null || (r.delivery_date as string) < lt);
      return builder;
    },
    maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
    order: (col: string, opts?: { ascending: boolean }) => (sorts.push({ col, asc: opts?.ascending ?? true }), builder),
    range: (from: number, to: number) => ((window = { from, to }), builder),
    then: (resolve: (v: { data: Row[]; error: null }) => unknown) => {
      if (sorts.length) {
        rows.sort((a, b) => {
          for (const { col, asc } of sorts) {
            const x = String(a[col]);
            const y = String(b[col]);
            if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
          }
          return 0;
        });
      }
      // like the real API: a request returns at most 1000 rows, and a range picks a slice of them
      const slice = window ? rows.slice(window.from, window.to + 1) : rows.slice(0, 1000);
      return Promise.resolve({ data: slice, error: null }).then(resolve);
    },
  };
  return builder;
}

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: query }) }));

import { computeDayOrderPlan } from "@/lib/orders/compute-day-order-plan";

const MONDAY = "2026-10-05";
const P = "product-1";
const report = (id: string, store: string, qty: number, delivery: string | null, createdAt: string, submission: string) => ({
  id, store_id: store, product_id: P, quantity_reported: qty, delivery_date: delivery, created_at: createdAt, submission_id: submission,
});

beforeEach(() => {
  tables.store_delivery_days = [
    { store_id: "A", weekday: "monday" },
    { store_id: "B", weekday: "monday" },
    { store_id: "C", weekday: "monday" },
    { store_id: "O", weekday: "monday" },
  ];
  // A, B e C são lojas da Rui; O é loja da Osório
  tables.production_units = [{ id: "u-osorio", slug: "osorio-de-paiva" }];
  tables.delivery_routes = [
    { id: "r-osorio", unit_id: "u-osorio" },
    { id: "r-rui", unit_id: "u-rui" },
  ];
  tables.stores = [
    { id: "A", route_id: "r-rui" },
    { id: "B", route_id: "r-rui" },
    { id: "C", route_id: "r-rui" },
    { id: "O", route_id: "r-osorio" },
  ];
  tables.store_product_mins = ["A", "B", "C", "O"].map((s) => ({ store_id: s, product_id: P, min_quantity: 10 }));
  tables.products = [{ id: P, name: "Pudim", sector_id: "s1", unit: "un" }];
  tables.store_stock_reports = [];
  tables.late_report_decisions = [];
});

describe("computeDayOrderPlan with more than 1000 report rows", () => {
  it("still sees the stores whose reports are the oldest", async () => {
    tables.store_stock_reports = [
      report("old-c", "C", 3, MONDAY, "2026-09-01T10:00:00Z", "sub-c"),
      ...Array.from({ length: 1100 }, (_, i) =>
        report(`a${i}`, "A", 5, MONDAY, `2026-10-02T10:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}Z`, `sub-a${i}`)
      ),
    ];
    const contributions = (await computeDayOrderPlan(MONDAY)).byProduct.get(P)!;
    expect(contributions.get("C")).toEqual({ quantity: 7, reportId: "old-c" });
    expect(contributions.get("A")?.quantity).toBe(5);
  });
});

describe("computeDayOrderPlan fallback to the last order", () => {
  it("uses this cycle's report when the store sent one (latest wins)", async () => {
    tables.store_stock_reports = [
      report("r1", "A", 8, MONDAY, "2026-10-01T10:00:00Z", "s1"),
      report("r2", "A", 4, MONDAY, "2026-10-02T10:00:00Z", "s2"),
    ];
    const plan = await computeDayOrderPlan(MONDAY);
    expect(plan.byProduct.get(P)!.get("A")).toEqual({ quantity: 6, reportId: "r2" });
  });

  it("falls back to the store's most recent earlier submission when it didn't send this cycle", async () => {
    tables.store_stock_reports = [
      report("old1", "B", 9, "2026-09-29", "2026-09-28T10:00:00Z", "sub-old"),
      report("new1", "B", 2, "2026-10-03", "2026-10-02T10:00:00Z", "sub-new"),
      report("a1", "A", 5, MONDAY, "2026-10-02T11:00:00Z", "sub-a"),
    ];
    const contributions = (await computeDayOrderPlan(MONDAY)).byProduct.get(P)!;
    expect(contributions.get("A")).toEqual({ quantity: 5, reportId: "a1" });
    expect(contributions.get("B")).toEqual({ quantity: 8, reportId: "new1" }); // most recent, not the older 9
  });

  it("never uses a report meant for a later cycle", async () => {
    tables.store_stock_reports = [report("future", "B", 1, "2026-10-12", "2026-10-02T10:00:00Z", "sub-f")];
    const plan = await computeDayOrderPlan(MONDAY);
    expect(plan.byProduct.get(P)?.has("B") ?? false).toBe(false);
  });

  it("Osório: a loja usa o último pedido enviado, mesmo marcado para uma entrega mais à frente", async () => {
    tables.store_stock_reports = [
      report("old", "O", 9, "2026-09-29", "2026-09-28T10:00:00Z", "sub-old"),
      report("future", "O", 2, "2026-10-12", "2026-10-02T10:00:00Z", "sub-f"),
    ];
    const plan = await computeDayOrderPlan(MONDAY);
    expect(plan.byProduct.get(P)!.get("O")).toEqual({ quantity: 8, reportId: "future" });
  });

  it("Osório: se a loja enviou para esta entrega, vale o pedido desta entrega", async () => {
    tables.store_stock_reports = [
      report("cycle", "O", 4, MONDAY, "2026-10-01T10:00:00Z", "sub-c"),
      report("future", "O", 2, "2026-10-12", "2026-10-02T10:00:00Z", "sub-f"),
    ];
    const plan = await computeDayOrderPlan(MONDAY);
    expect(plan.byProduct.get(P)!.get("O")).toEqual({ quantity: 6, reportId: "cycle" });
  });

  it("a store that never reported contributes nothing", async () => {
    tables.store_stock_reports = [report("a1", "A", 5, MONDAY, "2026-10-02T11:00:00Z", "sub-a")];
    const contributions = (await computeDayOrderPlan(MONDAY)).byProduct.get(P)!;
    expect(contributions.has("C")).toBe(false);
  });

  it("excluding a store's only cycle report makes it fall back to the older one", async () => {
    tables.store_stock_reports = [
      report("older", "A", 7, "2026-09-29", "2026-09-28T10:00:00Z", "sub-old"),
      report("late", "A", 1, MONDAY, "2026-10-03T10:00:00Z", "sub-late"),
    ];
    const plan = await computeDayOrderPlan(MONDAY, { excludeReportIds: new Set(["late"]) });
    expect(plan.byProduct.get(P)!.get("A")).toEqual({ quantity: 3, reportId: "older" });
  });
});

describe("reports the admin chose not to consider", () => {
  it("stay out of the plan, falling back to the store's earlier order", async () => {
    tables.store_stock_reports = [
      report("older", "A", 7, "2026-09-29", "2026-09-28T10:00:00Z", "sub-old"),
      report("late", "A", 1, MONDAY, "2026-10-03T10:00:00Z", "sub-late"),
    ];
    tables.late_report_decisions = [
      { report_id: "late", decision: "kept", delivery_date: MONDAY, decided_at: "2026-10-03T12:00:00Z" },
    ];
    const plan = await computeDayOrderPlan(MONDAY);
    expect(plan.byProduct.get(P)!.get("A")).toEqual({ quantity: 3, reportId: "older" });
  });

  it("a later decision to include wins over an earlier one to keep it out", async () => {
    tables.store_stock_reports = [report("late", "A", 1, MONDAY, "2026-10-03T10:00:00Z", "sub-late")];
    tables.late_report_decisions = [
      { report_id: "late", decision: "kept", delivery_date: MONDAY, decided_at: "2026-10-03T12:00:00Z" },
      { report_id: "late", decision: "regenerated", delivery_date: MONDAY, decided_at: "2026-10-03T13:00:00Z" },
    ];
    const plan = await computeDayOrderPlan(MONDAY);
    expect(plan.byProduct.get(P)!.get("A")).toEqual({ quantity: 9, reportId: "late" });
  });
});

describe("Cook & Chill (só Osório)", () => {
  const WEDNESDAY = "2026-10-07";
  beforeEach(() => {
    tables.products = [{ id: P, name: "Cupim", sector_id: "s1", unit: "kg", cook_chill: true }];
    tables.store_delivery_days = [
      { store_id: "O", weekday: "monday", cook_chill: true },
      { store_id: "O", weekday: "wednesday", cook_chill: false },
      { store_id: "A", weekday: "monday", cook_chill: false },
      { store_id: "A", weekday: "wednesday", cook_chill: false },
    ];
  });

  it("a loja do Osório recebe a proteína na entrega marcada com Cook & Chill", async () => {
    tables.store_stock_reports = [report("o1", "O", 2, MONDAY, "2026-10-01T10:00:00Z", "so")];
    const plan = await computeDayOrderPlan(MONDAY);
    expect(plan.byProduct.get(P)!.get("O")).toEqual({ quantity: 8, reportId: "o1" });
  });

  it("e não recebe na entrega sem Cook & Chill", async () => {
    tables.store_stock_reports = [report("o2", "O", 2, WEDNESDAY, "2026-10-01T10:00:00Z", "so")];
    const plan = await computeDayOrderPlan(WEDNESDAY);
    expect(plan.byProduct.get(P)?.get("O")).toBeUndefined();
  });

  it("loja do Osório sem nenhuma panelinha marcada continua recebendo em todas as entregas", async () => {
    tables.store_delivery_days = [
      { store_id: "O", weekday: "monday", cook_chill: false },
      { store_id: "O", weekday: "wednesday", cook_chill: false },
    ];
    tables.store_stock_reports = [report("o3", "O", 2, WEDNESDAY, "2026-10-01T10:00:00Z", "so")];
    const plan = await computeDayOrderPlan(WEDNESDAY);
    expect(plan.byProduct.get(P)!.get("O")).toEqual({ quantity: 8, reportId: "o3" });
  });

  it("Rui Barbosa não é afetada, mesmo com o produto marcado", async () => {
    tables.store_stock_reports = [report("a1", "A", 2, WEDNESDAY, "2026-10-01T10:00:00Z", "sa")];
    const plan = await computeDayOrderPlan(WEDNESDAY);
    expect(plan.byProduct.get(P)!.get("A")).toEqual({ quantity: 8, reportId: "a1" });
  });
});
