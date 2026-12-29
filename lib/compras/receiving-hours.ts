/**
 * Rodapé do pedido (dados da fábrica e horários de recebimento): sai na folha impressa, embaixo de cada fornecedor.
 * Fica em app_settings (chave factory_receiving_hours) em JSON, com quem atualizou por último e quando.
 */
export const RECEIVING_HOURS_KEY = "factory_receiving_hours";
/** Um texto só, editável na tela; o que estiver entre *asteriscos* sai em negrito, e um asterisco solto sai como está. */
export const DEFAULT_RECEIVING_HOURS = [
  "Pedido Fabrica Osorio de Paiva",
  "Fatura: 11.163.965/0008-98",
  "Entrega: Osorio de Paiva: 6554",
  "* *Horário de entrega fábrica:*",
  "*Seg a Sex* 08 as 12:00 | 13:00 as 16:00",
].join("\n");
export const MAX_RECEIVING_HOURS = 600;

export type ReceivingHours = { text: string; updatedAt: string | null; updatedBy: string | null };

/** Sem nada salvo vale o texto padrão; um texto salvo em branco quer dizer não imprimir rodapé nenhum. */
export function parseReceivingHours(value: string | null | undefined): ReceivingHours {
  const fallback: ReceivingHours = { text: DEFAULT_RECEIVING_HOURS, updatedAt: null, updatedBy: null };
  if (!value) return fallback;
  try {
    const saved = JSON.parse(value) as Partial<ReceivingHours> | null;
    if (!saved || typeof saved.text !== "string") return fallback;
    return { text: saved.text, updatedAt: saved.updatedAt ?? null, updatedBy: saved.updatedBy ?? null };
  } catch {
    return fallback;
  }
}

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Bloco que vai embaixo do pedido de cada fornecedor na folha impressa (vazio quando não há texto). */
export function receivingHoursHtml(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => escapeHtml(line).replace(/\*(?![\s*])([^*]*[^\s*])\*/g, "<b>$1</b>"));
  if (lines.length === 0) return "";
  return `<p class="h">${lines.join("<br>")}</p>`;
}
