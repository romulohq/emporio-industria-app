"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, X } from "lucide-react";
import { DecisionModal } from "@/components/compras/decision-modal";
import { shouldAlertLate } from "@/lib/compras/purchases";
import type { LateItem } from "@/lib/compras/late";

const KEY = "compras-atrasos-fechado";
const EVENT = "compras-atrasos-fechado-change";
function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
// sem armazenamento, o aviso fechado vale só até recarregar
let memory: string | null = null;
function read(): string | null {
  try {
    return window.localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
}
function remember(value: string) {
  memory = value;
  try {
    window.localStorage.setItem(KEY, value);
  } catch {
    // fica só na memória
  }
  window.dispatchEvent(new Event(EVENT));
}

const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
const dayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Pop-up de Compras: itens que passaram da data prevista e ainda não chegaram. */
export function LateAlert({ items, today }: { items: LateItem[]; today: string }) {
  const router = useRouter();
  const [deciding, setDeciding] = useState<LateItem | null>(null);
  // no servidor (undefined) não desenha nada: só o aparelho sabe se o aviso já foi fechado
  const stored = useSyncExternalStore<string | null | undefined>(subscribe, read, () => undefined);
  const ids = items.map((i) => i.id);
  if (stored === undefined || !shouldAlertLate(stored, today, ids)) return null;
  const close = () => remember(JSON.stringify({ day: today, ids }));

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4 print:hidden" role="alertdialog" aria-modal="true" aria-label="Itens que não chegaram no prazo">
        <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl">
          <header className="flex items-start gap-3 border-b border-red-100 px-5 py-4">
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-red-600" />
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold text-neutral-900">
                {items.length === 1 ? "1 item não chegou no prazo" : `${items.length} itens não chegaram no prazo`}
              </h2>
              <p className="text-sm text-neutral-500">A data prevista já passou e o recebimento não foi marcado.</p>
            </div>
            <button type="button" onClick={close} aria-label="Fechar aviso" className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100">
              <X className="h-5 w-5" />
            </button>
          </header>
          <ul className="min-h-0 divide-y divide-neutral-100 overflow-y-auto">
            {items.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-neutral-900">{i.name}</p>
                  <p className="text-xs text-neutral-500">
                    {i.supplierName}
                    {i.quantity !== null ? ` · ${fmt(i.quantity)} ${i.unit ?? ""}` : ""} · pedido de {dayLabel(i.purchaseDate)}
                  </p>
                  <p className="text-xs font-semibold text-red-600">
                    previsto {dayLabel(i.dueDate)} · {i.daysLate} {i.daysLate === 1 ? "dia" : "dias"} de atraso
                  </p>
                  {i.note && <p className="text-xs italic text-neutral-500">“{i.note}”</p>}
                </div>
                {i.previousCycle && (
                  <button type="button" onClick={() => setDeciding(i)} className="shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700">
                    O que fazer?
                  </button>
                )}
              </li>
            ))}
          </ul>
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-100 px-5 py-3">
            <Link href="/compras/materias-primas/recebimento" onClick={close} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
              Ver no Recebimento
            </Link>
            <button type="button" onClick={close} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800">
              Fechar
            </button>
          </footer>
        </div>
      </div>
      {deciding && (
        <DecisionModal
          key={deciding.id}
          item={deciding}
          today={today}
          onClose={() => setDeciding(null)}
          onSaved={() => {
            setDeciding(null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}
