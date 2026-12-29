import { describe, expect, it } from "vitest";
import { DEFAULT_RECEIVING_HOURS, parseReceivingHours, receivingHoursHtml } from "./receiving-hours";

describe("horários de recebimento da fábrica", () => {
  it("usa o horário padrão enquanto ninguém salvou outro", () => {
    expect(parseReceivingHours(null).text).toBe(DEFAULT_RECEIVING_HOURS);
    expect(parseReceivingHours("não é json").text).toBe(DEFAULT_RECEIVING_HOURS);
  });

  it("devolve a última atualização salva", () => {
    const saved = { text: "Seg a Sáb 07 as 11:00", updatedAt: "2026-12-29T12:00:00Z", updatedBy: "Ana" };
    expect(parseReceivingHours(JSON.stringify(saved))).toEqual(saved);
  });

  it("respeita o campo salvo em branco: não imprime nada", () => {
    const hours = parseReceivingHours(JSON.stringify({ text: "" }));
    expect(hours.text).toBe("");
    expect(receivingHoursHtml(hours.text)).toBe("");
  });

  it("imprime uma linha por linha escrita, com *negrito* e sem HTML digitado", () => {
    expect(receivingHoursHtml("*Seg a Sex* 08 as 12:00\n\nSáb <08 as 11:00>")).toBe(
      '<p class="h"><b>Seg a Sex</b> 08 as 12:00<br>Sáb &lt;08 as 11:00&gt;</p>'
    );
  });

  it("o rodapé padrão ocupa duas linhas, com um asterisco antes do título do horário", () => {
    const html = receivingHoursHtml(DEFAULT_RECEIVING_HOURS);
    expect(html.split("<br>")).toHaveLength(2);
    expect(html).toContain("<br>* <b>Horário de entrega fábrica:</b> <b>Seg a Sex</b> 08 as 12:00");
  });
});
