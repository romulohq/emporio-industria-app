/** Situação de um item do pedido de hortifrut, a partir do que foi pedido e do que chegou. */
export type DeliveryState = "vazio" | "aguardando" | "recebido" | "menos" | "mais" | "faltou" | "sem_pedido";

export const DELIVERY_LABEL: Record<Exclude<DeliveryState, "vazio">, string> = {
  aguardando: "Aguardando",
  recebido: "Recebido",
  menos: "Chegou menos",
  mais: "Chegou mais",
  faltou: "Faltou",
  sem_pedido: "Veio sem pedido",
};

export function deliveryState(ordered: number | null, received: number | null): DeliveryState {
  const asked = ordered !== null && ordered > 0;
  // sem pedido: só importa se mesmo assim chegou alguma coisa
  if (!asked) return received !== null && received > 0 ? "sem_pedido" : "vazio";
  if (received === null) return "aguardando";
  if (received === 0) return "faltou";
  if (received < ordered) return "menos";
  if (received > ordered) return "mais";
  return "recebido";
}
