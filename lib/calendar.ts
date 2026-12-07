import { addDaysISO } from "@/lib/dates";

export const MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export const WEEKDAY_HEADERS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export type NoteColor = "amber" | "rose" | "sky" | "violet" | "slate";

export const NOTE_COLOR_KEYS: NoteColor[] = ["amber", "rose", "sky", "violet", "slate"];

/** Classes completas (o Tailwind só gera o que aparece escrito por inteiro). */
export const NOTE_COLORS: Record<NoteColor, { label: string; day: string; chip: string; dot: string }> = {
  amber: { label: "Amarelo", day: "bg-amber-200 text-amber-950", chip: "bg-amber-100 text-amber-900", dot: "bg-amber-400" },
  rose: { label: "Rosa", day: "bg-rose-200 text-rose-950", chip: "bg-rose-100 text-rose-900", dot: "bg-rose-400" },
  sky: { label: "Azul", day: "bg-sky-200 text-sky-950", chip: "bg-sky-100 text-sky-900", dot: "bg-sky-400" },
  violet: { label: "Roxo", day: "bg-violet-200 text-violet-950", chip: "bg-violet-100 text-violet-900", dot: "bg-violet-400" },
  slate: { label: "Cinza", day: "bg-slate-300 text-slate-950", chip: "bg-slate-100 text-slate-800", dot: "bg-slate-400" },
};

export function isNoteColor(value: unknown): value is NoteColor {
  return typeof value === "string" && (NOTE_COLOR_KEYS as string[]).includes(value);
}

export type CalendarNoteLike = { id: string; start_date: string; end_date: string; text: string; color: string };

export type GridDay = { date: string; inMonth: boolean };

const pad = (n: number) => String(n).padStart(2, "0");

/** Semanas (domingo a sábado) que cobrem o mês, com os dias de fora do mês marcados. `month` vai de 1 a 12. */
export function monthGrid(year: number, month: number): GridDay[][] {
  const first = `${year}-${pad(month)}-01`;
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1, 12)).getUTCDay(); // 0 = domingo
  const daysInMonth = new Date(Date.UTC(year, month, 0, 12)).getUTCDate();
  const start = addDaysISO(first, -firstWeekday);
  const weeks = Math.ceil((firstWeekday + daysInMonth) / 7);
  const prefix = `${year}-${pad(month)}-`;
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDaysISO(start, w * 7 + d);
      return { date, inMonth: date.startsWith(prefix) };
    }),
  );
}

/** A marcação cobre este dia? (o período vai do início ao fim, inclusive) */
export function noteCoversDate(note: { start_date: string; end_date: string }, dateISO: string): boolean {
  return note.start_date <= dateISO && dateISO <= note.end_date;
}

/** Marcações que tocam o mês (`month` de 1 a 12), pela data de início. */
export function notesOfMonth<T extends { start_date: string; end_date: string }>(notes: T[], year: number, month: number): T[] {
  const monthStart = `${year}-${pad(month)}-01`;
  const monthEnd = `${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0, 12)).getUTCDate())}`;
  return notes
    .filter((n) => n.start_date <= monthEnd && n.end_date >= monthStart)
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.end_date.localeCompare(b.end_date));
}

/** "05/02" ou "05/02 a 12/02" */
export function formatNotePeriod(note: { start_date: string; end_date: string }): string {
  const short = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
  return note.start_date === note.end_date ? short(note.start_date) : `${short(note.start_date)} a ${short(note.end_date)}`;
}

export function isISODate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
