const TIME_ZONE = "America/Fortaleza";

/** Hora de um instante, no horário de Fortaleza (ex.: 10:32). */
export function formatClock(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

/** O dia da tela: o parâmetro ?data=AAAA-MM-DD quando é uma data válida, senão o dia de hoje. */
export function pickDate(param: string | string[] | undefined, today: string): string {
  const value = Array.isArray(param) ? param[0] : param;
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : today;
}

/** Minutos como "12 min" ou "1 h 05". */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}
