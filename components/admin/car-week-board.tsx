"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowLeftRight, ArrowUp, CookingPot, MoreVertical, Plus, Truck, X } from "lucide-react";
import { WEEKDAY_ORDER, WEEKDAY_LABELS, PERIOD_LABELS, PERIOD_ORDER } from "@/lib/format/labels";
import { BRAND_ACCENT, BRAND_LABEL, BRANDS, storeBrandOf } from "@/lib/stores/brand";
import { CARS, carName } from "@/lib/logistics/cars";
import type { Groups } from "@/lib/stores/schedule-groups";
import type { DeliveryPeriod, Weekday } from "@/lib/types/database.types";

type StoreOption = { id: string; name: string };

/** A cor de cada carro: Carro 1 no roxo do sistema, Carro 2 no laranja. */
const CAR_TONE: Record<number, { badge: string; stripe: string }> = {
  1: { badge: "bg-gradient-to-br from-[#8b7cf6] to-[#6b5be6]", stripe: "from-[#6b5be6] to-[#a99df7]" },
  2: { badge: "bg-gradient-to-br from-orange-500 to-orange-600", stripe: "from-orange-600 to-orange-300" },
};

/** Altura que o menu precisa abaixo do botão, contando a barra de salvar presa no pé da tela. */
const MENU_ROOM = 230;

const EXACT_COLORS = "[-webkit-print-color-adjust:exact] [print-color-adjust:exact]";

/** "Todas as marcas": a semana de cada carro, com as paradas numeradas na ordem em que o motorista vai fazer. */
export function CarWeekBoard({
  groups,
  stores,
  storeName,
  carHeaders,
  cookChillEnabled,
  cookChill,
  today,
  onToggleCookChill,
  onMoveUp,
  onMoveDown,
  onRemove,
  onMoveToCar,
  onAdd,
}: {
  groups: Groups;
  stores: StoreOption[];
  storeName: (id: string) => string;
  carHeaders?: Record<number, ReactNode>;
  cookChillEnabled: boolean;
  /** chaves "dia:loja" marcadas com Cook & Chill */
  cookChill: Set<string>;
  /** dia da semana de hoje, para destacar a coluna */
  today?: Weekday;
  onToggleCookChill: (day: Weekday, storeId: string) => void;
  onMoveUp: (car: number, day: Weekday, period: DeliveryPeriod, index: number) => void;
  onMoveDown: (car: number, day: Weekday, period: DeliveryPeriod, index: number) => void;
  onRemove: (car: number, day: Weekday, period: DeliveryPeriod, index: number) => void;
  onMoveToCar: (car: number, target: number, day: Weekday, period: DeliveryPeriod, storeId: string) => void;
  onAdd: (car: number, day: Weekday, storeId: string) => void;
}) {
  const [menu, setMenu] = useState<{ key: string; style: CSSProperties } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Element;
      // o próprio botão dos três pontinhos abre e fecha sozinho
      if (!menuRef.current?.contains(target) && !target.closest("[data-store-menu]")) close();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    // o menu fica preso à tela: se a página rolar ou mudar de tamanho, ele fecha
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menu]);

  /** O menu é desenhado por cima de tudo (fora da grade), abaixo do botão ou, sem espaço, acima dele. */
  function toggleMenu(key: string, button: HTMLElement) {
    if (menu?.key === key) return setMenu(null);
    const rect = button.getBoundingClientRect();
    const up = window.innerHeight - rect.bottom < MENU_ROOM;
    setMenu({
      key,
      style: {
        // na primeira coluna de uma tela estreita o menu (192px) não pode sair pela esquerda
        right: Math.min(document.documentElement.clientWidth - rect.right, document.documentElement.clientWidth - 200),
        ...(up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
      },
    });
  }

  function menuItem(icon: ReactNode, label: string, action: () => void, className = "text-neutral-700 hover:bg-neutral-50") {
    return (
      <button
        type="button"
        onClick={() => {
          action();
          setMenu(null);
        }}
        className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs ${className}`}
      >
        {icon} {label}
      </button>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-neutral-500 print:text-[2.6mm]">
        {BRANDS.map((b) => (
          <span key={b.key} className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${EXACT_COLORS}`} style={{ backgroundColor: BRAND_ACCENT[b.key] }} />
            {b.label}
          </span>
        ))}
        {cookChillEnabled && (
          <span className="flex items-center gap-1.5">
            <span className={`rounded bg-orange-100 p-0.5 text-orange-700 ${EXACT_COLORS}`}>
              <CookingPot className="h-3 w-3" />
            </span>
            Dia de Cook &amp; Chill<span className="print:hidden">: clique na panelinha para marcar ou tirar</span>
          </span>
        )}
      </div>

      {CARS.map((car) => {
        const week = groups[car];
        const stops = WEEKDAY_ORDER.reduce((sum, day) => sum + week[day].morning.length + week[day].afternoon.length, 0);
        return (
          <section
            key={car}
            className="rounded-2xl border border-neutral-200/80 bg-white shadow-[0_10px_30px_-18px_rgba(30,20,60,0.35)] print:rounded-none print:border-0 print:shadow-none"
          >
            <div className={`h-1 rounded-t-2xl bg-gradient-to-r print:hidden ${CAR_TONE[car].stripe}`} />
            <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 print:px-0 print:py-[1mm]">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm print:hidden ${CAR_TONE[car].badge}`}>
                <Truck className="h-5 w-5" strokeWidth={2} />
              </span>
              <div className="leading-tight">
                <h3 className="text-base font-semibold text-neutral-900 print:text-[3.6mm]">{carName(car)}</h3>
                <p className="text-xs text-neutral-400 print:text-[2.6mm]">
                  {stops === 0 ? "Nenhuma entrega na semana" : `${stops} ${stops === 1 ? "entrega" : "entregas"} na semana`}
                </p>
              </div>
              <div className="ml-auto">{carHeaders?.[car]}</div>
            </header>

            {/* em telas largas as sete colunas cabem e o menu das lojas pode sair da grade; nas estreitas, rola para o lado */}
            <div className="overflow-x-auto border-t border-neutral-100 xl:overflow-visible print:overflow-visible print:border-0">
              <div className="grid min-w-[1050px] grid-cols-7 divide-x divide-neutral-100 xl:min-w-0 print:min-w-0 print:gap-[2mm] print:divide-x-0">
                {WEEKDAY_ORDER.map((day) => {
                  const assigned = new Set(CARS.flatMap((k) => [...groups[k][day].morning, ...groups[k][day].afternoon]));
                  const available = stores.filter((s) => !assigned.has(s.id));
                  const count = week[day].morning.length + week[day].afternoon.length;
                  const isToday = day === today;
                  let order = 0;

                  return (
                    <div
                      key={day}
                      className={`flex min-w-0 flex-col print:min-h-[55mm] print:break-inside-avoid print:rounded-[1.5mm] print:border print:border-[var(--sheet-line,#d9d5f7)] ${isToday ? "bg-[#6b5be6]/[0.045] print:bg-transparent" : ""}`}
                    >
                      <div
                        className={`flex items-center justify-center gap-1.5 px-2 pb-2 pt-2.5 print:justify-center print:bg-[var(--sheet-main,#6b5be6)] print:py-[1.4mm] ${EXACT_COLORS}`}
                      >
                        <span
                          className={`text-[11px] font-semibold uppercase tracking-[0.12em] print:text-[2.8mm] print:text-white ${isToday ? "text-[#6b5be6]" : "text-neutral-500"}`}
                        >
                          {WEEKDAY_LABELS[day]}
                        </span>
                        {count > 0 && (
                          <span
                            className={`rounded-full px-1.5 text-[10px] font-semibold leading-4 print:hidden ${isToday ? "bg-[#6b5be6] text-white" : "bg-neutral-100 text-neutral-500"}`}
                          >
                            {count}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col gap-1.5 px-1.5 pb-1.5 print:gap-[0.8mm] print:px-[1mm] print:pt-[1mm]">
                        {count === 0 && <p className="py-3 text-center text-[11px] text-neutral-300 print:text-[2.6mm]">Sem entregas</p>}

                        {PERIOD_ORDER.map((period) => {
                          const list = week[day][period];
                          if (list.length === 0) return null;
                          return (
                            <div key={period} className="space-y-1.5 print:space-y-[0.8mm]">
                              {/* com tudo de manhã (o normal), o nome do turno só repetiria; ele aparece quando há entrega à tarde */}
                              {week[day].afternoon.length > 0 && (
                                <p className="px-1 pt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-neutral-400 print:text-[2.2mm]">
                                  {PERIOD_LABELS[period]}
                                </p>
                              )}
                              <ul className="space-y-1.5 print:space-y-[0.8mm]">
                                {list.map((storeId, index) => {
                                  const name = storeName(storeId);
                                  const brand = storeBrandOf(name);
                                  const rowKey = `${car}:${day}:${period}:${storeId}`;
                                  const isOpen = menu?.key === rowKey;
                                  const marked = cookChill.has(`${day}:${storeId}`);
                                  order += 1;
                                  return (
                                    <li
                                      key={storeId}
                                      className={`group flex items-center gap-1.5 rounded-lg border bg-white py-1.5 pl-1.5 pr-0.5 shadow-[0_1px_2px_rgba(20,16,50,0.05)] transition hover:-translate-y-px hover:shadow-md print:rounded-[1mm] print:py-[0.8mm] print:shadow-none ${EXACT_COLORS} ${brand === "cafe" ? "border-[#858a6c]/30 bg-gradient-to-r from-[#f4f1e8] to-white" : "border-neutral-200/80"}`}
                                    >
                                      <span
                                        className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white print:h-[3.4mm] print:w-[3.4mm] print:text-[2.2mm] ${EXACT_COLORS}`}
                                        style={{ backgroundColor: BRAND_ACCENT[brand] }}
                                        title={`${order}ª parada · ${BRAND_LABEL[brand]}`}
                                      >
                                        {order}
                                      </span>
                                      <span className="min-w-0 flex-1 text-[11.5px] font-medium leading-tight text-neutral-800 [overflow-wrap:anywhere] print:text-[2.7mm]">
                                        {name}
                                      </span>
                                      {cookChillEnabled && (
                                        <button
                                          type="button"
                                          onClick={() => onToggleCookChill(day, storeId)}
                                          aria-pressed={marked}
                                          title={marked ? "Cook & Chill neste dia (clique para tirar)" : "Marcar Cook & Chill neste dia"}
                                          className={
                                            marked
                                              ? `shrink-0 rounded-md bg-orange-100 p-0.5 text-orange-700 ${EXACT_COLORS}`
                                              : "shrink-0 rounded-md p-0.5 text-neutral-200 transition group-hover:text-neutral-400 hover:bg-neutral-100 print:hidden"
                                          }
                                        >
                                          <CookingPot className="h-3.5 w-3.5 print:h-[3mm] print:w-[3mm]" />
                                          <span className="sr-only">Cook & Chill</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        data-store-menu
                                        aria-expanded={isOpen}
                                        onClick={(e) => toggleMenu(rowKey, e.currentTarget)}
                                        className="shrink-0 rounded-md p-0.5 text-neutral-300 transition group-hover:text-neutral-500 hover:bg-neutral-100 print:hidden"
                                        aria-label={`Opções de ${name}`}
                                      >
                                        <MoreVertical className="h-3.5 w-3.5" />
                                      </button>

                                      {isOpen && createPortal(
                                        <div
                                          ref={menuRef}
                                          style={menu.style}
                                          className="fixed z-50 w-48 rounded-xl border border-neutral-200 bg-white py-1 shadow-xl"
                                        >
                                          {menuItem(<ArrowUp className="h-3.5 w-3.5" />, "Mover para cima", () => onMoveUp(car, day, period, index))}
                                          {menuItem(<ArrowDown className="h-3.5 w-3.5" />, "Mover para baixo", () => onMoveDown(car, day, period, index))}
                                          {CARS.filter((target) => target !== car).map((target) => (
                                            <div key={target}>
                                              {menuItem(<ArrowLeftRight className="h-3.5 w-3.5" />, `Passar para o ${carName(target)}`, () =>
                                                onMoveToCar(car, target, day, period, storeId)
                                              )}
                                            </div>
                                          ))}
                                          {menuItem(
                                            <X className="h-3.5 w-3.5" />,
                                            "Remover",
                                            () => onRemove(car, day, period, index),
                                            "text-red-600 hover:bg-red-50"
                                          )}
                                        </div>,
                                        document.body
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          );
                        })}

                        <label className="relative mt-auto flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-neutral-200 py-1.5 text-[11px] font-medium text-neutral-400 transition hover:border-[#6b5be6]/50 hover:bg-[#6b5be6]/5 hover:text-[#6b5be6] focus-within:border-[#6b5be6] print:hidden">
                          <Plus className="h-3.5 w-3.5" />
                          Adicionar
                          {/* a lista de lojas é a do próprio navegador, por cima do botão e invisível */}
                          <select
                            value=""
                            onChange={(e) => onAdd(car, day, e.target.value)}
                            className="absolute inset-0 cursor-pointer text-sm text-neutral-800 opacity-0"
                            aria-label={`Adicionar loja: ${carName(car)}, ${WEEKDAY_LABELS[day]}`}
                          >
                            <option value="">+ adicionar loja</option>
                            {available.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
