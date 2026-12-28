import { describe, expect, it } from "vitest";
import { staysInReceiving } from "@/lib/compras/purchases";

const today = "2026-12-28";
const older = { today, fullList: false };

describe("staysInReceiving", () => {
  it("cancelado ou refeito sai, mesmo no dia em que foi decidido", () => {
    const item = { status: "faltou", receivedAt: "2026-12-28T13:42:00Z" };
    for (const resolution of ["cancelar", "recomprar", "trocar_fornecedor"]) {
      expect(staysInReceiving(item, { ...older, resolution })).toBe(false);
    }
  });

  it("continuar aguardando permanece", () => {
    expect(staysInReceiving({ status: "aguardando", receivedAt: null }, { ...older, resolution: "ainda_chega" })).toBe(true);
  });

  it("sem devolutiva, o que ainda não chegou permanece", () => {
    expect(staysInReceiving({ status: "aguardando", receivedAt: null }, older)).toBe(true);
    expect(staysInReceiving({ status: "faltou", receivedAt: "2026-12-23T12:00:00Z" }, older)).toBe(true);
  });

  it("de pedido anterior, o recebido só aparece no dia em que chegou (horário de Fortaleza)", () => {
    expect(staysInReceiving({ status: "recebido", receivedAt: "2026-12-28T03:30:00Z" }, older)).toBe(true);
    expect(staysInReceiving({ status: "recebido", receivedAt: "2026-12-28T02:30:00Z" }, older)).toBe(false);
  });

  it("no pedido atual o recebido continua contando", () => {
    expect(staysInReceiving({ status: "recebido", receivedAt: "2026-12-22T12:00:00Z" }, { today, fullList: true })).toBe(true);
  });
});
