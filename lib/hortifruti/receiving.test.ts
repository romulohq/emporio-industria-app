import { describe, expect, it } from "vitest";
import { deliveryState } from "./receiving";

describe("situação do recebimento de hortifrut", () => {
  it("compara o que chegou com o que foi pedido", () => {
    expect(deliveryState(null, null)).toBe("vazio");
    expect(deliveryState(10, null)).toBe("aguardando");
    expect(deliveryState(10, 10)).toBe("recebido");
    expect(deliveryState(10, 7)).toBe("menos");
    expect(deliveryState(10, 12)).toBe("mais");
    expect(deliveryState(10, 0)).toBe("faltou");
    expect(deliveryState(null, 3)).toBe("sem_pedido");
    expect(deliveryState(0, 0)).toBe("vazio");
  });
});
