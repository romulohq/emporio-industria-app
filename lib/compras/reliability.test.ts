import { describe, expect, it } from "vitest";
import { itemOutcome, supplierReliability, suggestedLeadDays, tierOf, type ReliabilityItem, type ReliabilityIncident } from "@/lib/compras/reliability";

const base: ReliabilityItem = {
  id: "i1",
  supplierId: "s1",
  supplierName: "ABNER",
  purchaseDate: "2026-12-14",
  expectedDate: "2026-12-16",
  status: "recebido",
  quantity: 10,
  receivedQuantity: 10,
  receivedDate: "2026-12-16",
};
const TODAY = "2026-12-19";

describe("itemOutcome", () => {
  it("recebido no dia previsto ou antes é no prazo", () => {
    expect(itemOutcome(base, undefined, TODAY).outcome).toBe("no_prazo");
    expect(itemOutcome({ ...base, receivedDate: "2026-12-15" }, undefined, TODAY).outcome).toBe("no_prazo");
  });
  it("recebido depois do dia previsto é atraso com os dias contados", () => {
    expect(itemOutcome({ ...base, receivedDate: "2026-12-18" }, undefined, TODAY)).toEqual({ outcome: "atrasou", lateDays: 2 });
  });
  it("aguardando com previsão vencida está em atraso; dentro do prazo não é avaliado", () => {
    expect(itemOutcome({ ...base, status: "aguardando", receivedDate: null }, undefined, TODAY)).toEqual({ outcome: "em_atraso", lateDays: 3 });
    expect(itemOutcome({ ...base, status: "aguardando", receivedDate: null, expectedDate: "2026-12-20" }, undefined, TODAY).outcome).toBe("aguardando");
  });
  it("faltou é faltou", () => {
    expect(itemOutcome({ ...base, status: "faltou", receivedDate: null }, undefined, TODAY).outcome).toBe("faltou");
  });
  it("a devolutiva de 'não entregue' vale como atraso mesmo com o recebimento lançado depois", () => {
    const inc: ReliabilityIncident = { itemId: "i1", kind: "nao_entregue", resolution: "ja_chegou", daysLate: 3 };
    expect(itemOutcome({ ...base, receivedDate: "2026-12-19" }, inc, TODAY)).toEqual({ outcome: "atrasou", lateDays: 3 });
  });
  it("'não entregue' cancelado (nunca chegou) conta como faltou", () => {
    const inc: ReliabilityIncident = { itemId: "i1", kind: "nao_entregue", resolution: "cancelar", daysLate: 3 };
    expect(itemOutcome({ ...base, status: "faltou", receivedDate: null }, inc, TODAY).outcome).toBe("faltou");
  });
});

describe("supplierReliability", () => {
  const items: ReliabilityItem[] = [
    { ...base, id: "a" },
    { ...base, id: "b", receivedDate: "2026-12-15" },
    { ...base, id: "c", receivedDate: "2026-12-18", receivedQuantity: 4 },
    { ...base, id: "d", status: "faltou", receivedDate: null },
    { ...base, id: "e", status: "aguardando", receivedDate: null, expectedDate: "2026-12-25" },
    { ...base, id: "x", supplierId: "s2", supplierName: "BRF" },
  ];
  const [abner, brf] = (() => {
    const r = supplierReliability(items, [{ itemId: "d", kind: "faltou", resolution: "trocar_fornecedor", daysLate: null }], TODAY);
    return [r.find((s) => s.supplierId === "s1")!, r.find((s) => s.supplierId === "s2")!];
  })();

  it("conta cada resultado e ignora o que ainda está no prazo", () => {
    expect(abner.evaluated).toBe(4);
    expect(abner.onTime).toBe(2);
    expect(abner.late).toBe(1);
    expect(abner.missed).toBe(1);
    expect(abner.partial).toBe(1);
    expect(abner.onTimeRate).toBe(50);
    expect(abner.avgLateDays).toBe(2);
  });
  it("registra as devolutivas e o prazo real médio", () => {
    expect(abner.incidents).toBe(1);
    expect(abner.switchedAway).toBe(1);
    // a: 3 dias (14→16), b: 2 dias (14→15), c: 5 dias (14→18): média 3,3
    expect(abner.avgActualDays).toBe(3.3);
    expect(suggestedLeadDays(abner)).toBe(4);
  });
  it("fornecedor com poucos itens vai para o fim e fica sem classificação", () => {
    expect(brf.evaluated).toBe(1);
    expect(tierOf(brf.onTimeRate, brf.evaluated)).toBe("sem_dados");
    const sorted = supplierReliability(items, [], TODAY);
    expect(sorted[sorted.length - 1].supplierId).toBe("s2");
  });
  it("faixas de desempenho", () => {
    expect(tierOf(95, 10)).toBe("confiavel");
    expect(tierOf(80, 10)).toBe("atencao");
    expect(tierOf(50, 10)).toBe("critico");
    expect(tierOf(100, 2)).toBe("sem_dados");
  });
});
