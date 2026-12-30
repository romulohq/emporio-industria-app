"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, ArrowDown, CookingPot, MoreVertical, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { WEEKDAY_ORDER, WEEKDAY_LABELS, PERIOD_LABELS, PERIOD_ORDER } from "@/lib/format/labels";
import type { DeliveryPeriod, Weekday } from "@/lib/types/database.types";
import { storeBrandOf } from "@/lib/stores/brand";
import { CarWeekBoard } from "@/components/admin/car-week-board";
import { buildGroups, cookChillKeys, toEntries, type DaySchedule, type Groups, type InitialEntry } from "@/lib/stores/schedule-groups";

type StoreOption = { id: string; name: string };
export function WeeklyScheduleEditor({
  unitId,
  brand,
  byCar = false,
  carHeaders,
  today,
  cookChillEnabled = false,
  stores,
  initialEntries,
  saveAction,
}: {
  unitId: string;
  /** Osório: o editor mostra só as lojas de uma marca, e salvar mexe só nelas */
  brand?: string;
  /** Osório, aba "Todas as marcas": as duas marcas juntas, com uma grade para cada carro */
  byCar?: boolean;
  /** o que vai ao lado do título de cada carro (motorista e veículo fixos) */
  carHeaders?: Record<number, ReactNode>;
  /** dia da semana de hoje, para destacar a coluna em "Todas as marcas" */
  today?: Weekday;
  /** só a Fábrica Osório tem Cook & Chill: nas outras rotas (Rui Barbosa) a grade não mostra nada disso */
  cookChillEnabled?: boolean;
  stores: StoreOption[];
  initialEntries: InitialEntry[];
  saveAction: (formData: FormData) => void | Promise<void>;
}) {
  const router = useRouter();
  const storeName = useMemo(() => {
    const map = new Map(stores.map((s) => [s.id, s.name]));
    return (id: string) => map.get(id) ?? "?";
  }, [stores]);

  const [groups, setGroups] = useState<Groups>(() => buildGroups(initialEntries, byCar, storeName));
  // Cook & Chill: dias (por loja) em que a loja recebe as proteínas do Cook & Chill
  const [cookChill, setCookChill] = useState<Set<string>>(() => cookChillKeys(initialEntries));
  // o que está salvo (muda quando o servidor devolve a grade depois de salvar)
  const savedJson = useMemo(
    () => JSON.stringify(toEntries(buildGroups(initialEntries, byCar, storeName), byCar, cookChillKeys(initialEntries))),
    [initialEntries, byCar, storeName]
  );

  const [openRow, setOpenRow] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openRow) return;
    function onClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenRow(null);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [openRow]);

  /** Muda um dia de um carro sem tocar no resto. */
  function changeDay(car: number, day: Weekday, change: (next: DaySchedule) => void) {
    setGroups((prev) => {
      const next = { morning: [...prev[car][day].morning], afternoon: [...prev[car][day].afternoon] };
      change(next);
      return { ...prev, [car]: { ...prev[car], [day]: next } };
    });
  }

  function moveUp(car: number, day: Weekday, period: DeliveryPeriod, index: number) {
    changeDay(car, day, (next) => {
      const arr = next[period];
      if (index > 0) [arr[index - 1], arr[index]] = [arr[index], arr[index - 1]];
      else if (period === "afternoon") next.morning.push(next.afternoon.splice(0, 1)[0]);
    });
  }

  function moveDown(car: number, day: Weekday, period: DeliveryPeriod, index: number) {
    changeDay(car, day, (next) => {
      const arr = next[period];
      if (index < arr.length - 1) [arr[index], arr[index + 1]] = [arr[index + 1], arr[index]];
      else if (period === "morning") next.afternoon.unshift(next.morning.splice(index, 1)[0]);
    });
  }

  function removeFromDay(car: number, day: Weekday, period: DeliveryPeriod, index: number) {
    changeDay(car, day, (next) => next[period].splice(index, 1));
  }

  function moveToCar(car: number, target: number, day: Weekday, period: DeliveryPeriod, storeId: string) {
    changeDay(car, day, (next) => (next[period] = next[period].filter((id) => id !== storeId)));
    changeDay(target, day, (next) => (next[period] = [...next[period].filter((id) => id !== storeId), storeId]));
  }

  function toggleCookChill(day: Weekday, storeId: string) {
    setCookChill((prev) => {
      const next = new Set(prev);
      const key = `${day}:${storeId}`;
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  function addToDay(car: number, day: Weekday, storeId: string) {
    if (!storeId) return;
    changeDay(car, day, (next) => next.morning.push(storeId));
  }

  const scheduleJson = useMemo(
    () => JSON.stringify(toEntries(groups, byCar, cookChillEnabled ? cookChill : new Set())),
    [groups, byCar, cookChill, cookChillEnabled]
  );

  const isDirty = scheduleJson !== savedJson;

  // warn on browser-level navigation (tab close, refresh, typed URL)
  useEffect(() => {
    if (!isDirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  // warn on in-app navigation (sidebar links, unit pills, etc.)
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isDirty) return;
    function onClickCapture(e: MouseEvent) {
      const anchor = (e.target as HTMLElement).closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === "_blank") return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingHref(url.pathname + url.search);
    }
    document.addEventListener("click", onClickCapture, true);
    return () => document.removeEventListener("click", onClickCapture, true);
  }, [isDirty]);

  async function handleSaveAndLeave() {
    setSaving(true);
    const fd = new FormData();
    fd.set("unit_id", unitId);
    if (brand) fd.set("brand", brand);
    fd.set("schedule", scheduleJson);
    await saveAction(fd);
    setSaving(false);
    if (pendingHref) router.push(pendingHref);
    setPendingHref(null);
  }

  function handleLeaveWithoutSaving() {
    if (pendingHref) router.push(pendingHref);
    setPendingHref(null);
  }

  return (
    <>
      {/* the delivery grid is the one print that needs landscape; everything else stays portrait */}
      <style>{"@media print { @page { size: A4 landscape; margin: 10mm; } }"}</style>
      <form action={saveAction} className="space-y-4">
        <input type="hidden" name="unit_id" value={unitId} />
        {brand && <input type="hidden" name="brand" value={brand} />}
        <input type="hidden" name="schedule" value={scheduleJson} />

        <div className="flex justify-end print:hidden">
          <Button
            type="button"
            variant="secondary"
            onClick={() => window.print()}
            className="gap-1.5"
          >
            <Printer className="h-4 w-4" />
            Imprimir
          </Button>
        </div>

        {byCar ? (
          <CarWeekBoard
            groups={groups}
            stores={stores}
            storeName={storeName}
            carHeaders={carHeaders}
            cookChillEnabled={cookChillEnabled}
            cookChill={cookChill}
            today={today}
            onToggleCookChill={toggleCookChill}
            onMoveUp={moveUp}
            onMoveDown={moveDown}
            onRemove={removeFromDay}
            onMoveToCar={moveToCar}
            onAdd={addToDay}
          />
        ) : (
          <>
            <div className="grid gap-2 overflow-x-auto pb-2 sm:grid-cols-7 print:grid-cols-7 print:gap-[2mm] print:overflow-visible print:pb-0">
              {WEEKDAY_ORDER.map((day) => {
                const assignedIds = new Set([...groups[1][day].morning, ...groups[1][day].afternoon]);
                const available = stores.filter((s) => !assignedIds.has(s.id));

                return (
                  <div key={day} className="min-w-[150px] overflow-hidden rounded-lg border border-neutral-200 bg-white print:min-h-[120mm] print:min-w-0 print:break-inside-avoid print:rounded-[1.5mm] print:border-[var(--sheet-line,#d9d5f7)]">
                    <div className="border-b border-neutral-100 bg-neutral-50 px-3 py-2 text-center text-xs font-semibold uppercase text-neutral-600 print:border-0 print:bg-[var(--sheet-main,#6b5be6)] print:py-[1.6mm] print:text-[3mm] print:tracking-wider print:text-white [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
                      {WEEKDAY_LABELS[day]}
                    </div>

                    {PERIOD_ORDER.map((period) => (
                      <div key={period}>
                        <div className="border-b border-neutral-100 bg-neutral-50/60 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-400 print:border-[var(--sheet-soft-line,#e6e3fa)] print:bg-[var(--sheet-soft,#f3f1fd)] print:py-[0.8mm] print:text-[2.4mm] print:text-[var(--sheet-main,#6b5be6)] [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
                          {PERIOD_LABELS[period]}
                        </div>
                        <ul className="divide-y divide-neutral-100">
                          {groups[1][day][period].map((storeId, index) => {
                            const rowKey = `${day}:${period}:${storeId}`;
                            const isOpen = openRow === rowKey;
                            return (
                              <li
                                key={storeId}
                                // Rui mistura as duas marcas: na folha impressa as lojas do Café saem com a faixa e o fundo do verde-oliva
                                className={`relative flex items-center justify-between gap-1 px-2 py-1.5 text-xs text-neutral-800 print:px-[1.6mm] print:py-[1.2mm] print:text-[2.9mm] ${!brand && storeBrandOf(storeName(storeId)) === "cafe" ? "print:border-l-[1mm] print:border-l-[#858a6c] print:bg-[#f4f1e8] [-webkit-print-color-adjust:exact] [print-color-adjust:exact]" : ""}`}
                              >
                                <span className="truncate print:overflow-visible print:whitespace-normal print:leading-tight">{storeName(storeId)}</span>
                                {cookChillEnabled && (
                                <button
                                  type="button"
                                  onClick={() => toggleCookChill(day, storeId)}
                                  aria-pressed={cookChill.has(`${day}:${storeId}`)}
                                  title={cookChill.has(`${day}:${storeId}`) ? "Cook & Chill neste dia (clique para tirar)" : "Marcar Cook & Chill neste dia"}
                                  className={
                                    cookChill.has(`${day}:${storeId}`)
                                      ? "ml-auto shrink-0 rounded bg-orange-100 p-0.5 text-orange-700 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]"
                                      : "ml-auto shrink-0 rounded p-0.5 text-neutral-300 hover:bg-neutral-100 hover:text-neutral-600 print:hidden"
                                  }
                                >
                                  <CookingPot className="h-3.5 w-3.5 print:h-[3.2mm] print:w-[3.2mm]" />
                                  <span className="sr-only">Cook & Chill</span>
                                </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setOpenRow(isOpen ? null : rowKey)}
                                  className="shrink-0 rounded p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 print:hidden"
                                  aria-label="Opções da loja"
                                >
                                  <MoreVertical className="h-3.5 w-3.5" />
                                </button>

                                {isOpen && (
                                  <div
                                    ref={menuRef}
                                    className="absolute right-1 top-full z-10 mt-0.5 w-40 rounded-md border border-neutral-200 bg-white py-1 shadow-lg"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        moveUp(1, day, period, index);
                                        setOpenRow(null);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-neutral-700 hover:bg-neutral-50"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" /> Mover para cima
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        moveDown(1, day, period, index);
                                        setOpenRow(null);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-neutral-700 hover:bg-neutral-50"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" /> Mover para baixo
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        removeFromDay(1, day, period, index);
                                        setOpenRow(null);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-red-600 hover:bg-red-50"
                                    >
                                      <X className="h-3.5 w-3.5" /> Remover
                                    </button>
                                  </div>
                                )}
                              </li>
                            );
                          })}
                          {groups[1][day][period].length === 0 && (
                            <li className="px-2 py-1.5 text-center text-xs text-neutral-400 print:py-[1mm] print:text-[var(--sheet-line,#c9c4f5)]">—</li>
                          )}
                        </ul>
                      </div>
                    ))}

                    <div className="p-2 print:hidden">
                      <Select
                        value=""
                        onChange={(e) => {
                          addToDay(1, day, e.target.value);
                          e.target.value = "";
                        }}
                        className="text-xs"
                      >
                        <option value="">+ adicionar loja</option>
                        {available.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                );
              })}
            </div>

            {cookChillEnabled && (
            <p className="flex items-center gap-1.5 text-xs text-neutral-500 print:text-[2.8mm] print:text-[#6b7390]">
              <span className="rounded bg-orange-100 p-0.5 text-orange-700 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
                <CookingPot className="h-3.5 w-3.5 print:h-[3.2mm] print:w-[3.2mm]" />
              </span>
              = dia de envio do Cook &amp; Chill (proteínas). <span className="print:hidden">Clique na panelinha da loja para marcar ou tirar.</span>
            </p>
            )}
          </>
        )}

        {byCar ? (
          <div className="sticky bottom-3 z-30 flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-neutral-200 bg-white/90 px-4 py-3 shadow-[0_12px_30px_-14px_rgba(30,20,60,0.45)] backdrop-blur print:hidden">
            <p className="mr-auto flex items-center gap-2 text-xs text-neutral-500" role="status">
              <span className={`h-2 w-2 rounded-full ${isDirty ? "bg-orange-500" : "bg-emerald-500"}`} />
              {isDirty ? "Há alterações que ainda não foram salvas" : "Tudo salvo"}
            </p>
            <Button type="submit">Salvar dias de entrega</Button>
          </div>
        ) : (
          <Button type="submit" className="print:hidden">
            Salvar dias de entrega
          </Button>
        )}
      </form>

      {pendingHref && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-lg bg-white p-5 shadow-xl">
            <h3 className="text-sm font-semibold text-neutral-900">Deseja salvar as alterações?</h3>
            <p className="mt-1 text-sm text-neutral-500">
              Você fez alterações nos dias de entrega que ainda não foram salvas.
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="ghost" onClick={() => setPendingHref(null)} disabled={saving}>
                Cancelar
              </Button>
              <Button type="button" variant="secondary" onClick={handleLeaveWithoutSaving} disabled={saving}>
                Sair sem salvar
              </Button>
              <Button type="button" onClick={handleSaveAndLeave} disabled={saving}>
                {saving ? "Salvando…" : "Salvar e sair"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
