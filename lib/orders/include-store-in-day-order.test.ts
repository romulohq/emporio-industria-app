import { beforeEach, describe, expect, it, vi } from "vitest";
import { includeStoreInDayOrder } from "@/lib/orders/include-store-in-day-order";
import { summarizeSubmissions } from "@/lib/orders/store-submissions";

// banco de mentira, só com o que a inclusão usa: esta função escreve nas ordens reais, então é testada aqui
type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
let nextId = 0;

function query(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let action: { kind: "select" } | { kind: "insert" | "update" | "upsert"; value: Row } = { kind: "select" };
  const rows = () => (db[table] ??= []);
  const run = () => {
    if (action.kind === "insert") {
      const row = { id: `novo-${++nextId}`, ...action.value };
      rows().push(row);
      return [row];
    }
    if (action.kind === "upsert") {
      const { value } = action;
      const found = rows().find((r) => r.order_id === value.order_id && r.store_id === value.store_id);
      if (found) Object.assign(found, value);
      else rows().push({ ...value });
      return [];
    }
    const found = rows().filter((r) => filters.every((f) => f(r)));
    if (action.kind === "update") for (const r of found) Object.assign(r, action.value);
    return found;
  };
  const builder = {
    select: () => builder,
    order: () => builder,
    limit: () => builder,
    eq: (col: string, v: unknown) => (filters.push((r) => r[col] === v), builder),
    in: (col: string, v: unknown[]) => (filters.push((r) => v.includes(r[col])), builder),
    insert: (value: Row) => ((action = { kind: "insert", value }), builder),
    update: (value: Row) => ((action = { kind: "update", value }), builder),
    upsert: (value: Row) => ((action = { kind: "upsert", value }), builder),
    single: async () => ({ data: run()[0] ?? null, error: null }),
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
    then: (resolve: (v: { data: Row[]; error: null }) => void) => resolve({ data: run(), error: null }),
  };
  return builder;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: query }) }));

const TODAY = "2026-12-28"; // segunda

const report = (product_id: string, quantity_reported: number, submission_id = "envio-1") => ({
  id: `${submission_id}-${product_id}`,
  store_id: "loja",
  product_id,
  submission_id,
  quantity_reported,
  created_at: "2026-12-28T12:00:00Z",
  delivery_date: null,
});

beforeEach(() => {
  for (const key of Object.keys(db)) delete db[key];
  db.store_product_mins = [
    { store_id: "loja", product_id: "coxinha", min_quantity: 10 },
    { store_id: "loja", product_id: "frango", min_quantity: 5 },
  ];
  db.store_delivery_days = [];
  db.products = [
    { id: "coxinha", sector_id: "salgados", cook_chill: false },
    { id: "frango", sector_id: "cozinha", cook_chill: true },
  ];
  db.store_stock_reports = [report("coxinha", 4), report("frango", 1)];
  db.production_orders = [];
  db.production_order_contributions = [];
});

describe("includeStoreInDayOrder com o envio escolhido", () => {
  it("cria a ordem de hoje já marcada como gerada, com o que falta, travado", async () => {
    const result = await includeStoreInDayOrder("loja", TODAY, { submissionId: "envio-1", todayISO: TODAY });
    expect(result).toMatchObject({ products: 2, skippedCookChill: 0 });
    expect(db.production_orders.map((o) => [o.product_id, o.quantity, o.delivery_date])).toEqual([
      ["coxinha", 6, TODAY],
      ["frango", 4, TODAY],
    ]);
    expect(db.production_orders.every((o) => o.generated_at !== null)).toBe(true);
    expect(db.production_order_contributions.every((c) => c.locked === true)).toBe(true);
  });

  it("data programada: a ordem não é marcada como gerada (senão os envios das outras lojas cairiam como atrasados)", async () => {
    await includeStoreInDayOrder("loja", "2026-12-31", { submissionId: "envio-1", todayISO: TODAY });
    expect(db.production_orders.map((o) => o.generated_at)).toEqual([null, null]);
  });

  it("terça é separada na segunda: já vale como gerada", async () => {
    await includeStoreInDayOrder("loja", "2026-12-29", { submissionId: "envio-1", todayISO: TODAY });
    expect(db.production_orders.every((o) => o.generated_at !== null)).toBe(true);
  });

  it("soma numa ordem aberta e não duplica se adicionar duas vezes", async () => {
    db.production_orders = [{ id: "aberta", product_id: "coxinha", delivery_date: TODAY, source: "auto_route", status: "pending", quantity: 20, generated_at: null }];
    await includeStoreInDayOrder("loja", TODAY, { submissionId: "envio-1", todayISO: TODAY });
    await includeStoreInDayOrder("loja", TODAY, { submissionId: "envio-1", todayISO: TODAY });
    expect(db.production_orders.find((o) => o.id === "aberta")?.quantity).toBe(26);
    expect(db.production_order_contributions.filter((c) => c.order_id === "aberta")).toHaveLength(1);
  });

  it("dia da rota sem Cook & Chill deixa as proteínas de fora e avisa", async () => {
    db.store_delivery_days = [
      { store_id: "loja", weekday: "monday", cook_chill: false },
      { store_id: "loja", weekday: "friday", cook_chill: true },
    ];
    const result = await includeStoreInDayOrder("loja", TODAY, { submissionId: "envio-1", todayISO: TODAY });
    expect(result).toMatchObject({ products: 1, skippedCookChill: 1 });
  });

  it("dia fora da rota (entrega extra) leva tudo o que a loja pediu", async () => {
    db.store_delivery_days = [{ store_id: "loja", weekday: "friday", cook_chill: true }];
    const result = await includeStoreInDayOrder("loja", TODAY, { submissionId: "envio-1", todayISO: TODAY });
    expect(result).toMatchObject({ products: 2, skippedCookChill: 0 });
  });

  it("usa o envio escolhido, não o mais recente", async () => {
    db.store_stock_reports.push(report("coxinha", 9, "envio-2"));
    await includeStoreInDayOrder("loja", TODAY, { submissionId: "envio-2", todayISO: TODAY });
    expect(db.production_orders.map((o) => [o.product_id, o.quantity])).toEqual([["coxinha", 1]]);
  });

  it("envio que não existe não cria nada", async () => {
    const result = await includeStoreInDayOrder("loja", TODAY, { submissionId: "outro", todayISO: TODAY });
    expect(result.sentAt).toBeNull();
    expect(db.production_orders).toEqual([]);
  });
});

describe("summarizeSubmissions", () => {
  const rows = [report("coxinha", 4, "novo"), report("frango", 5, "novo"), report("coxinha", 12, "antigo")];
  const mins = [
    { product_id: "coxinha", min_quantity: 10 },
    { product_id: "frango", min_quantity: 5 },
  ];

  it("conta o que falta em cada envio e onde ele já está", () => {
    const list = summarizeSubmissions(rows, mins, [{ reportId: "novo-coxinha", deliveryDate: TODAY }]);
    expect(list.map((s) => [s.submissionId, s.toSeparate, s.usedIn])).toEqual([
      ["novo", 1, [TODAY]],
      ["antigo", 0, []],
    ]);
  });

  it("leitura cortada no limite: o envio mais antigo, que pode estar incompleto, fica de fora", () => {
    expect(summarizeSubmissions(rows, mins, [], true).map((s) => s.submissionId)).toEqual(["novo"]);
  });
});
