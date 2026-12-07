import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { fortalezaDateISO, formatBrDate, weekdayOfISODate } from "@/lib/dates";
import { WEEKDAY_LABELS } from "@/lib/format/labels";
import { holidaysOfYear } from "@/lib/holidays";
import {
  MONTH_NAMES,
  NOTE_COLORS,
  NOTE_COLOR_KEYS,
  WEEKDAY_HEADERS,
  formatNotePeriod,
  isISODate,
  isNoteColor,
  monthGrid,
  noteCoversDate,
  notesOfMonth,
  type CalendarNoteLike,
  type NoteColor,
} from "@/lib/calendar";
import { addCalendarNote, deleteCalendarNote } from "./actions";

export const dynamic = "force-dynamic";

const pad = (n: number) => String(n).padStart(2, "0");
const HOLIDAY_DAY = "bg-green-200 text-green-950";
const navButton =
  "inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50";

type Params = { ano?: string; mes?: string; dia?: string };

function noteColorOf(note: CalendarNoteLike): NoteColor {
  return isNoteColor(note.color) ? note.color : "amber";
}

export default async function CalendarioPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const today = fortalezaDateISO();
  const yearParam = Number(params.ano);
  const year = Number.isInteger(yearParam) && yearParam >= 2000 && yearParam <= 2100 ? yearParam : Number(today.slice(0, 4));
  const monthParam = Number(params.mes);
  const month = Number.isInteger(monthParam) && monthParam >= 1 && monthParam <= 12 ? monthParam : null;
  const selected = isISODate(params.dia) && params.dia.startsWith(`${year}-`) ? params.dia : null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("calendar_notes")
    .select("id, start_date, end_date, text, color")
    .lte("start_date", `${year}-12-31`)
    .gte("end_date", `${year}-01-01`)
    .order("start_date");
  const notes = (data ?? []) as CalendarNoteLike[];
  const holidays = holidaysOfYear(year);

  return (
    <div className="space-y-5">
      {month === null ? (
        <YearView year={year} today={today} notes={notes} holidays={holidays} />
      ) : (
        <MonthView year={year} month={month} today={today} selected={selected} notes={notes} holidays={holidays} />
      )}
    </div>
  );
}

// ---------- ano inteiro

function YearView({
  year,
  today,
  notes,
  holidays,
}: {
  year: number;
  today: string;
  notes: CalendarNoteLike[];
  holidays: { date: string; name: string }[];
}) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/dashboard/calendario?ano=${year - 1}`} className={navButton} aria-label={`Calendário ${year - 1}`}>
          <ChevronLeft className="h-4 w-4" />
          {year - 1}
        </Link>
        <h1 className="flex-1 text-center text-2xl font-extrabold text-neutral-900">Calendário {year}</h1>
        <Link href={`/dashboard/calendario?ano=${year + 1}`} className={navButton} aria-label={`Calendário ${year + 1}`}>
          {year + 1}
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500">
        <Link href="/dashboard" className="font-semibold text-orange-600 hover:underline">
          ← Voltar ao painel
        </Link>
        <span className="flex items-center gap-1.5">
          <span className={`inline-block h-3 w-3 rounded ${HOLIDAY_DAY.split(" ")[0]}`} /> Feriado
        </span>
        {NOTE_COLOR_KEYS.map((key) => (
          <span key={key} className="flex items-center gap-1.5">
            <span className={`inline-block h-3 w-3 rounded ${NOTE_COLORS[key].dot}`} /> {NOTE_COLORS[key].label}
          </span>
        ))}
        <span className="text-neutral-400">Clique em um mês ou em um dia para ver e fazer marcações.</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
          <MiniMonth key={m} year={year} month={m} today={today} notes={notes} holidays={holidays} />
        ))}
      </div>
    </>
  );
}

function MiniMonth({
  year,
  month,
  today,
  notes,
  holidays,
}: {
  year: number;
  month: number;
  today: string;
  notes: CalendarNoteLike[];
  holidays: { date: string; name: string }[];
}) {
  const monthHref = `/dashboard/calendario?ano=${year}&mes=${month}`;
  const holidayByDate = new Map(holidays.map((h) => [h.date, h.name]));
  const monthNotes = notesOfMonth(notes, year, month);
  const monthHolidays = holidays.filter((h) => h.date.startsWith(`${year}-${pad(month)}-`));

  return (
    <section className="rounded-2xl border border-neutral-200/70 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <h2 className="mb-2 text-center">
        <Link href={monthHref} className="text-sm font-bold uppercase tracking-wide text-neutral-800 hover:text-orange-600">
          {MONTH_NAMES[month - 1]} {year}
        </Link>
      </h2>
      <div className="grid grid-cols-7 gap-y-0.5 text-center">
        {WEEKDAY_HEADERS.map((d) => (
          <span key={d} className="pb-1 text-[10px] font-semibold text-neutral-400">
            {d}
          </span>
        ))}
        {monthGrid(year, month)
          .flat()
          .map(({ date, inMonth }) => {
            if (!inMonth) return <span key={date} />;
            const holiday = holidayByDate.get(date);
            const dayNotes = notes.filter((n) => noteCoversDate(n, date));
            const color = dayNotes[0] ? NOTE_COLORS[noteColorOf(dayNotes[0])].day : holiday ? HOLIDAY_DAY : "text-neutral-700 hover:bg-neutral-100";
            const title = [holiday, ...dayNotes.map((n) => n.text)].filter(Boolean).join(" · ");
            return (
              <Link
                key={date}
                href={`${monthHref}&dia=${date}`}
                title={title || undefined}
                className={`mx-auto flex h-7 w-7 items-center justify-center rounded-md text-xs ${color} ${
                  holiday && dayNotes[0] ? "underline decoration-green-600 decoration-2 underline-offset-2" : ""
                } ${date === today ? "font-extrabold ring-2 ring-orange-500" : ""}`}
              >
                {Number(date.slice(8))}
              </Link>
            );
          })}
      </div>

      {(monthHolidays.length > 0 || monthNotes.length > 0) && (
        <ul className="mt-3 space-y-1 border-t border-neutral-100 pt-2 text-xs">
          {monthHolidays.map((h) => (
            <li key={h.date} className="flex gap-2">
              <span className="w-5 shrink-0 text-right font-semibold text-green-700">{Number(h.date.slice(8))}</span>
              <span className="text-neutral-700">{h.name}</span>
            </li>
          ))}
          {monthNotes.map((n) => (
            <li key={n.id} className="flex gap-2">
              <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${NOTE_COLORS[noteColorOf(n)].dot}`} />
              <span className="min-w-0 text-neutral-700">
                <span className="font-semibold">{formatNotePeriod(n)}</span> {n.text}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- um mês

function MonthView({
  year,
  month,
  today,
  selected,
  notes,
  holidays,
}: {
  year: number;
  month: number;
  today: string;
  selected: string | null;
  notes: CalendarNoteLike[];
  holidays: { date: string; name: string }[];
}) {
  const prev = month === 1 ? { y: year - 1, m: 12 } : { y: year, m: month - 1 };
  const next = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };
  const href = (y: number, m: number) => `/dashboard/calendario?ano=${y}&mes=${m}`;
  const holidayByDate = new Map(holidays.map((h) => [h.date, h.name]));
  const monthNotes = notesOfMonth(notes, year, month);
  const defaultDate = selected ?? (today.startsWith(`${year}-${pad(month)}-`) ? today : `${year}-${pad(month)}-01`);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href(prev.y, prev.m)} className={navButton} aria-label="Mês anterior">
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <h1 className="min-w-[10rem] text-center text-2xl font-extrabold text-neutral-900">
          {MONTH_NAMES[month - 1]} {year}
        </h1>
        <Link href={href(next.y, next.m)} className={navButton} aria-label="Próximo mês">
          <ChevronRight className="h-4 w-4" />
        </Link>
        <Link href={`/dashboard/calendario?ano=${year}`} className={`${navButton} ml-auto`}>
          Ver o ano {year}
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="overflow-hidden rounded-2xl border border-neutral-200/70 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="grid grid-cols-7 border-b border-neutral-100 bg-neutral-50">
            {WEEKDAY_HEADERS.map((d) => (
              <span key={d} className="px-2 py-2 text-center text-xs font-semibold text-neutral-500">
                {d}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthGrid(year, month)
              .flat()
              .map(({ date, inMonth }) => {
                const holiday = holidayByDate.get(date);
                const dayNotes = notes.filter((n) => noteCoversDate(n, date));
                const isToday = date === today;
                return (
                  <Link
                    key={date}
                    href={`${href(year, month)}&dia=${date}`}
                    className={`flex min-h-[5.5rem] flex-col gap-1 border-b border-r border-neutral-100 p-1.5 hover:bg-orange-50/40 ${
                      inMonth ? "" : "bg-neutral-50/60 text-neutral-300"
                    } ${date === selected ? "bg-orange-50 ring-2 ring-inset ring-orange-400" : ""}`}
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                        isToday ? "bg-orange-500 text-white" : inMonth ? "text-neutral-700" : "text-neutral-300"
                      }`}
                    >
                      {Number(date.slice(8))}
                    </span>
                    {inMonth && holiday && (
                      <span className={`truncate rounded px-1.5 py-0.5 text-[11px] font-medium ${HOLIDAY_DAY}`} title={holiday}>
                        {holiday}
                      </span>
                    )}
                    {inMonth &&
                      dayNotes.map((n) => (
                        <span key={n.id} className={`truncate rounded px-1.5 py-0.5 text-[11px] font-medium ${NOTE_COLORS[noteColorOf(n)].chip}`} title={n.text}>
                          {n.text}
                        </span>
                      ))}
                  </Link>
                );
              })}
          </div>
        </section>

        <aside className="space-y-4">
          <form action={addCalendarNote} key={defaultDate} className="space-y-3 rounded-2xl border border-neutral-200/70 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
            <h2 className="text-sm font-bold text-neutral-900">Nova marcação</h2>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs text-neutral-500">
                De
                <input type="date" name="start_date" defaultValue={defaultDate} required className="h-9 w-full rounded-lg border border-neutral-300 px-2 text-sm text-neutral-900" />
              </label>
              <label className="space-y-1 text-xs text-neutral-500">
                Até (opcional)
                <input type="date" name="end_date" className="h-9 w-full rounded-lg border border-neutral-300 px-2 text-sm text-neutral-900" />
              </label>
            </div>
            <label className="block space-y-1 text-xs text-neutral-500">
              Observação
              <input
                name="text"
                required
                maxLength={200}
                placeholder="Ex.: Férias da Maria"
                className="h-9 w-full rounded-lg border border-neutral-300 px-2 text-sm text-neutral-900"
              />
            </label>
            <fieldset className="flex items-center gap-2">
              <legend className="sr-only">Cor</legend>
              <span className="text-xs text-neutral-500">Cor</span>
              {NOTE_COLOR_KEYS.map((key, i) => (
                <label key={key} className="cursor-pointer" title={NOTE_COLORS[key].label}>
                  <input type="radio" name="color" value={key} defaultChecked={i === 0} className="peer sr-only" />
                  <span className={`block h-6 w-6 rounded-full ${NOTE_COLORS[key].dot} ring-offset-2 peer-checked:ring-2 peer-checked:ring-neutral-800 peer-focus-visible:ring-2`} />
                  <span className="sr-only">{NOTE_COLORS[key].label}</span>
                </label>
              ))}
            </fieldset>
            <button type="submit" className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-orange-500 text-sm font-semibold text-white hover:bg-orange-600">
              <Plus className="h-4 w-4" />
              Adicionar marcação
            </button>
            <p className="text-[11px] text-neutral-400">Todo mundo que usa o painel vê as marcações. Para um dia só, deixe o “Até” em branco.</p>
          </form>

          <section className="rounded-2xl border border-neutral-200/70 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
            <h2 className="mb-2 text-sm font-bold text-neutral-900">Neste mês</h2>
            {monthNotes.length === 0 && holidays.every((h) => !h.date.startsWith(`${year}-${pad(month)}-`)) ? (
              <p className="text-sm text-neutral-400">Nada marcado.</p>
            ) : (
              <ul className="space-y-2">
                {holidays
                  .filter((h) => h.date.startsWith(`${year}-${pad(month)}-`))
                  .map((h) => (
                    <li key={h.date} className="flex items-start gap-2 text-sm">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-green-500" />
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold text-neutral-800">{formatBrDate(h.date)}</span>{" "}
                        <span className="text-neutral-700">{h.name}</span>{" "}
                        <span className="text-xs text-neutral-400">{WEEKDAY_LABELS[weekdayOfISODate(h.date)]}</span>
                      </span>
                    </li>
                  ))}
                {monthNotes.map((n) => (
                  <li key={n.id} className="flex items-start gap-2 text-sm">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${NOTE_COLORS[noteColorOf(n)].dot}`} />
                    <span className="min-w-0 flex-1 break-words">
                      <span className="font-semibold text-neutral-800">{formatNotePeriod(n)}</span> <span className="text-neutral-700">{n.text}</span>
                    </span>
                    <form action={deleteCalendarNote}>
                      <input type="hidden" name="id" value={n.id} />
                      <button type="submit" className="rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-600" aria-label={`Apagar a marcação ${n.text}`} title="Apagar marcação">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
