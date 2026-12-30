import { describe, expect, it } from "vitest";
import { allowedNoticeKinds, noticeWhen, pendingNotices } from "./count-notices";

describe("avisos de contagem", () => {
  it("mostra só o que a pessoa não fechou, do mais novo para o mais antigo", () => {
    const list = [
      { id: "a", updated_at: "2026-12-28T10:00:00Z" },
      { id: "b", updated_at: "2026-12-29T10:00:00Z" },
      { id: "c", updated_at: "2026-12-29T12:00:00Z" },
    ];
    expect(pendingNotices(list, new Set(["c"])).map((n) => n.id)).toEqual(["b", "a"]);
  });

  it("mostra cada aviso só para quem tem o módulo da contagem", () => {
    expect(allowedNoticeKinds(["compras", "compras-materias"], false)).toEqual(["materias"]);
    expect(allowedNoticeKinds(["compras", "compras-hortifrut", "estoque"], false)).toEqual(["hortifrut", "congelados"]);
    expect(allowedNoticeKinds(["produtos", "pedidos"], false)).toEqual([]);
    // sem o menu Compras, a parte marcada sozinha não vale; administrador com o menu vê as duas partes
    expect(allowedNoticeKinds(["compras-materias"], false)).toEqual([]);
    expect(allowedNoticeKinds(["compras"], true)).toEqual(["hortifrut", "materias"]);
  });

  it("diz quando foi lançada, no horário de Fortaleza", () => {
    const now = new Date("2026-12-29T15:00:00Z");
    expect(noticeWhen({ updated_at: "2026-12-29T11:12:00Z", count_date: "2026-12-29" }, now)).toBe("hoje às 08:12");
    expect(noticeWhen({ updated_at: "2026-12-28T11:12:00Z", count_date: "2026-12-28" }, now)).toBe("28/12 às 08:12");
    expect(noticeWhen({ updated_at: "2026-12-29T11:12:00Z", count_date: "2026-12-23" }, now)).toBe("hoje às 08:12 · contagem de 23/12");
  });
});
