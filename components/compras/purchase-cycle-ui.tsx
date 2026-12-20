"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, HelpCircle, Lock, LockOpen, RefreshCw } from "lucide-react";
import { refreshCycleStock, resolveIncident, setPurchaseDay, startPurchaseCycle, unlockPurchaseCycle } from "@/app/(app)/compras/materias-primas/relatorio/actions";
import { KIND_LABEL, PURCHASE_DAYS, resolutionLabel, resolutionsFor } from "@/lib/compras/cycle";
import { addDaysISO } from "@/lib/dates";
import type { PurchaseIncidentKind, PurchaseIncidentResolution, Weekday } from "@/lib/types/database.types";

const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
const dayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** O dia da semana em que a compra é feita; só administradores mudam. */
export function PurchaseDaySelect({ value }: { value: Weekday | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
      Dia da compra
      <select
        value={value ?? ""}
        disabled={pending}
        onChange={(e) => {
          setError(null);
          startTransition(async () => {
            const result = await setPurchaseDay(e.target.value || null);
            if (result.error) setError(result.error);
            else router.refresh();
          });
        }}
        className="rounded-md border border-neutral-200 bg-white px-1.5 py-1 text-base text-neutral-700 focus:border-orange-500 focus:outline-none sm:text-xs"
      >
        <option value="">Sem dia fixo</option>
        {PURCHASE_DAYS.map((d) => (
          <option key={d.value} value={d.value}>
            {d.label}
          </option>
        ))}
      </select>
      {error && <span className="text-red-600">{error}</span>}
    </label>
  );
}

/** Texto de ajuda que só aparece quando o mouse passa por cima (ou o foco chega) no ícone. */
export function HoverHelp({ children, label = "Como funciona" }: { children: React.ReactNode; label?: string }) {
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        aria-label={label}
        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 focus-visible:bg-neutral-100 focus-visible:text-neutral-700"
      >
        <HelpCircle className="h-4 w-4" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-0 top-full z-30 mt-1.5 hidden w-80 max-w-[85vw] rounded-lg bg-neutral-900 px-3 py-2 text-left text-xs leading-relaxed text-white shadow-lg group-focus-within:block group-hover:block"
      >
        {children}
      </span>
    </span>
  );
}

/**
 * "Novo pedido de compras": trava o estoque para começar as cotações. Com a compra em andamento mostra o cadeado fechado
 * (e quem iniciou), com a opção de destravar à mão.
 */
export function NewPurchaseButton({ lock, due }: { lock: { byName: string; sinceLabel: string } | null; due: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function start() {
    if (
      !window.confirm(
        "Iniciar um novo pedido de compras?\n\n• O estoque fica travado na última contagem de cada item (as contagens feitas depois só entram se você apertar “Atualizar estoque”).\n• Os outros usuários são avisados de que você está em processo de compras.\n• O relatório recomeça: quantidades e pedidos feitos são zerados (fornecedores, prazos e itens ocultos continuam).\n• O que ficou atrasado, faltou ou chegou a menos aparece como incidência."
      )
    )
      return;
    setError(null);
    startTransition(async () => {
      const result = await startPurchaseCycle();
      if (result.error) setError(result.error);
      else router.refresh();
    });
  }

  function unlock() {
    if (!window.confirm("Destravar o estoque sem finalizar a compra? Os outros usuários deixam de ver o aviso de compra em andamento.")) return;
    setError(null);
    startTransition(async () => {
      const result = await unlockPurchaseCycle();
      if (result.error) setError(result.error);
      else router.refresh();
    });
  }

  if (lock) {
    return (
      <>
        <span
          title={`Estoque travado por ${lock.byName} desde ${lock.sinceLabel}`}
          className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-semibold text-amber-900"
        >
          <Lock className="h-4 w-4" aria-hidden />
          Estoque travado
          <span className="hidden font-normal text-amber-800/80 sm:inline">· {lock.byName}, {lock.sinceLabel}</span>
        </span>
        <button type="button" onClick={unlock} disabled={pending} className="text-xs text-neutral-500 underline-offset-2 hover:text-neutral-800 hover:underline disabled:opacity-60">
          {pending ? "Destravando..." : "Destravar"}
        </button>
        {error && <span className="text-sm text-red-600">{error}</span>}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={start}
        disabled={pending}
        className={`inline-flex items-center gap-2 rounded-lg border bg-white px-3.5 py-2 text-sm font-semibold text-neutral-800 transition-colors hover:bg-neutral-50 disabled:opacity-60 ${
          due ? "border-orange-400 ring-2 ring-orange-200" : "border-neutral-300"
        }`}
      >
        <LockOpen className="h-4 w-4 text-neutral-500" aria-hidden />
        {pending ? "Iniciando..." : "Novo pedido de compras"}
      </button>
      {error && <span className="text-sm text-red-600">{error}</span>}
    </>
  );
}

/** "Atualizar estoque": troca o estoque travado pela última contagem de cada item (vale também com a compra em andamento). */
export function RefreshStockButton({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending || disabled}
        onClick={() => {
          if (!window.confirm("Atualizar o estoque com a última contagem de cada item, inclusive as feitas depois que a compra começou? Os números do estoque neste relatório serão trocados (o que você já digitou de quantidade continua).")) return;
          setError(null);
          startTransition(async () => {
            const result = await refreshCycleStock();
            if (result.error) setError(result.error);
            else router.refresh();
          });
        }}
        title={disabled ? "Inicie um novo pedido de compras para travar o estoque; depois dá para atualizá-lo por aqui." : "Puxa de novo a última contagem de estoque."}
        className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-sm font-semibold text-neutral-800 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <RefreshCw className={`h-4 w-4 ${pending ? "animate-spin" : ""}`} />
        Atualizar estoque
      </button>
      {error && <span className="text-sm text-red-600">{error}</span>}
    </>
  );
}

export type IncidentView = {
  itemId: string;
  name: string;
  supplierName: string;
  kind: PurchaseIncidentKind;
  quantity: number | null;
  receivedQuantity: number | null;
  unit: string | null;
  expectedDate: string | null;
  purchaseDate: string;
  daysLate: number;
};

export type ResolvedIncidentView = {
  id: string;
  name: string;
  supplierName: string;
  kind: PurchaseIncidentKind;
  resolution: PurchaseIncidentResolution;
  newExpectedDate: string | null;
  note: string | null;
};

function detailOf(i: IncidentView): string {
  const unit = i.unit ? ` ${i.unit}` : "";
  const ordered = i.quantity !== null ? `pedido ${fmt(i.quantity)}${unit}` : "pedido sem quantidade";
  if (i.kind === "nao_entregue") {
    const due = dayLabel(i.expectedDate ?? i.purchaseDate);
    return `previsto ${due} · ${i.daysLate} ${i.daysLate === 1 ? "dia" : "dias"} de atraso · ${ordered}`;
  }
  if (i.kind === "faltou") return `não chegou · ${ordered}`;
  return `${ordered} · chegou ${i.receivedQuantity !== null ? `${fmt(i.receivedQuantity)}${unit}` : "—"}`;
}

const KIND_CHIP: Record<PurchaseIncidentKind, string> = {
  nao_entregue: "bg-red-50 text-red-700",
  faltou: "bg-orange-50 text-orange-700",
  chegou_menos: "bg-amber-50 text-amber-800",
};

/** Incidências do ciclo anterior: cada uma pede uma devolutiva, que fica registrada. */
export function PurchaseIncidents({ open, resolved, today }: { open: IncidentView[]; resolved: ResolvedIncidentView[]; today: string }) {
  const router = useRouter();
  const [choice, setChoice] = useState<Record<string, { resolution?: PurchaseIncidentResolution; date: string; note: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [, startTransition] = useTransition();

  if (open.length === 0 && resolved.length === 0) return null;
  const stateOf = (id: string) => choice[id] ?? { date: addDaysISO(today, 1), note: "" };
  const patch = (id: string, next: Partial<{ resolution: PurchaseIncidentResolution; date: string; note: string }>) =>
    setChoice((cur) => ({ ...cur, [id]: { ...stateOf(id), ...next } }));

  function save(i: IncidentView) {
    const s = stateOf(i.itemId);
    if (!s.resolution) return;
    setBusy(i.itemId);
    setError(null);
    startTransition(async () => {
      const result = await resolveIncident({
        item_id: i.itemId,
        resolution: s.resolution,
        new_expected_date: s.resolution === "ainda_chega" ? s.date : null,
        note: s.note.trim() || null,
      });
      setBusy(null);
      if (result.error) setError(result.error);
      else router.refresh();
    });
  }

  return (
    <section className={`rounded-xl border bg-white ${open.length > 0 ? "border-orange-200" : "border-neutral-200"}`}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
        {open.length > 0 ? <AlertTriangle className="h-4 w-4 text-orange-600" /> : <CheckCircle2 className="h-4 w-4 text-green-600" />}
        <h2 className="text-sm font-semibold text-neutral-900">Incidências do ciclo anterior</h2>
        {open.length > 0 ? (
          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
            {open.length} {open.length === 1 ? "pendente" : "pendentes"}
          </span>
        ) : (
          <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-700">todas resolvidas</span>
        )}
        {open.length > 0 && <span className="text-xs text-neutral-500">Registrar a devolutiva é opcional: ela deixa guardado o que foi feito e alimenta o desempenho dos fornecedores.</span>}
        {resolved.length > 0 && (
          <button type="button" onClick={() => setShowResolved((v) => !v)} className="ml-auto inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-800">
            {resolved.length} {resolved.length === 1 ? "resolvida" : "resolvidas"}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showResolved ? "rotate-180" : ""}`} />
          </button>
        )}
      </header>

      {error && <p className="mx-4 mb-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {open.length > 0 && (
        <ul className="divide-y divide-neutral-100 border-t border-neutral-100">
          {open.map((i) => {
            const s = stateOf(i.itemId);
            return (
              <li key={i.itemId} className="space-y-2 px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-sm font-semibold text-neutral-900">{i.name}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${KIND_CHIP[i.kind]}`}>{KIND_LABEL[i.kind]}</span>
                  <span className="text-xs text-neutral-500">
                    {i.supplierName} · {detailOf(i)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {resolutionsFor(i.kind).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => patch(i.itemId, { resolution: r })}
                      aria-pressed={s.resolution === r}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        s.resolution === r ? "border-orange-500 bg-orange-50 text-orange-700" : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                      }`}
                    >
                      {resolutionLabel(r, i.kind)}
                    </button>
                  ))}
                </div>
                {s.resolution && (
                  <div className="flex flex-wrap items-center gap-2">
                    {s.resolution === "ainda_chega" && (
                      <label className="flex items-center gap-1.5 text-xs text-neutral-600">
                        Nova previsão
                        <input
                          type="date"
                          min={today}
                          value={s.date}
                          onChange={(e) => patch(i.itemId, { date: e.target.value })}
                          className="rounded-md border border-neutral-300 px-2 py-1 text-base sm:text-xs"
                        />
                      </label>
                    )}
                    <input
                      value={s.note}
                      maxLength={300}
                      onChange={(e) => patch(i.itemId, { note: e.target.value })}
                      placeholder="Observação (opcional)"
                      aria-label={`Observação sobre ${i.name}`}
                      className="min-w-48 flex-1 rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-base placeholder:text-neutral-400 focus:border-orange-400 focus:bg-white focus:outline-none sm:text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => save(i)}
                      disabled={busy === i.itemId || (s.resolution === "ainda_chega" && !s.date)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {busy === i.itemId ? "Registrando..." : "Registrar devolutiva"}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {showResolved && resolved.length > 0 && (
        <ul className="divide-y divide-neutral-100 border-t border-neutral-100 bg-neutral-50/60">
          {resolved.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2 text-xs text-neutral-600">
              <span className="font-medium text-neutral-800">{r.name}</span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${KIND_CHIP[r.kind]}`}>{KIND_LABEL[r.kind]}</span>
              <span>{r.supplierName}</span>
              <span className="text-neutral-400">→</span>
              <span className="font-medium text-green-700">
                {resolutionLabel(r.resolution, r.kind)}
                {r.newExpectedDate ? ` (até ${dayLabel(r.newExpectedDate)})` : ""}
              </span>
              {r.note && <span className="italic text-neutral-500">“{r.note}”</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
