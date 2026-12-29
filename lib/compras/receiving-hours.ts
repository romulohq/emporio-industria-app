/**
 * Horários de recebimento da fábrica: saem na folha de impressão do pedido, embaixo de cada fornecedor.
 * Ficam em app_settings (chave factory_receiving_hours) em JSON, com quem atualizou por último e quando.
 */
export const RECEIVING_HOURS_KEY = "factory_receiving_hours";
export const RECEIVING_HOURS_TITLE = "Horário de entrega fábrica:";
export const DEFAULT_RECEIVING_HOURS = "Seg a Sex 08 as 12:00 | 13:00 as 16:00";
export const MAX_RECEIVING_HOURS = 300;

export type ReceivingHours = { text: string; updatedAt: string | null; updatedBy: string | null };

/** Sem nada salvo vale o horário padrão; um texto salvo em branco quer dizer não imprimir horário nenhum. */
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

/** Bloco que vai embaixo do pedido de cada fornecedor na folha impressa (vazio quando não há horário). */
export function receivingHoursHtml(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(escapeHtml);
  if (lines.length === 0) return "";
  return `<p class="h"><b>${RECEIVING_HOURS_TITLE}</b><br>${lines.join("<br>")}</p>`;
}
