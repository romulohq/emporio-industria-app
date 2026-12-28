import { describe, expect, it } from "vitest";
import { responseSheet, type ResponseSheetItem } from "@/lib/orders/response-sheet";

const item = (productName: string, sectorName: string, quantity: number, minQuantity: number | null): ResponseSheetItem => ({
  reportId: productName,
  code: null,
  productName,
  sectorName,
  unit: "pct",
  quantity,
  minQuantity,
  toProduce: minQuantity === null ? null : Math.max(0, minQuantity - quantity),
});

describe("responseSheet", () => {
  const sheet = responseSheet("EDP Teste", "2026-12-23T01:29:00Z", "2026-12-25", [
    item("MOLHO BRANCO", "Cozinha", 0, 4),
    item("CUPIM", "Cozinha", 10, 12),
    item("PAO DE QUEIJO", "Pães", 7, 15),
    item("COXINHA", "Salgados", 0, 17),
    item("EMPADA", "Salgados", 20, 10),
    item("SEM MINIMO", "Salgados", 3, null),
  ]);

  it("lista só o que precisa separar, por categoria como no romaneio", () => {
    expect(sheet.items.map((i) => [i.group, i.name, i.quantity])).toEqual([
      ["SALGADOS", "COXINHA", 17],
      ["PÃES", "PAO DE QUEIJO", 8],
      ["PROTEÍNAS", "CUPIM", 2],
      ["MOLHOS, SOPAS E OUTROS", "MOLHO BRANCO", 4],
    ]);
  });

  it("leva o estoque informado e o mínimo para as colunas de consulta", () => {
    expect(sheet.items[1]).toMatchObject({ reported: 7, min: 15, unit: "pct" });
  });

  it("mostra o dia da entrega e quando o estoque foi enviado (horário de Fortaleza)", () => {
    expect(sheet.subtitle).toBe("Romaneio de entrega · Sexta, 25/12");
    expect(sheet.stockSentNote).toBe("Estoque da loja enviado em 22/12/2026 às 22:29");
  });

  it("sem dia de entrega, fica só o nome da folha", () => {
    expect(responseSheet("EDP Teste", "2026-12-23T01:29:00Z", null, []).subtitle).toBe("Romaneio de entrega");
  });
});
