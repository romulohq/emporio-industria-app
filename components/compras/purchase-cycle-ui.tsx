"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, HelpCircle, Lock, LockOpen, RefreshCw, X } from "lucide-react";
import { refreshCycleStock, resolveIncident, startPurchaseCycle, unlockPurchaseCycle } from "@/app/(app)/compras/materias-primas/relatorio/actions";
import { KIND_LABEL, resolutionLabel, resolutionsFor } from "@/lib/compras/cycle";
import { addDaysISO } from "@/lib/dates";
import type { PurchaseIncidentKind, PurchaseIncidentResolution } from "@/lib/types/database.types";

const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
const dayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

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
        className="pointer-events-none absolute left-1/2 top-full z-30 mt-1.5 hidden w-80 -translate-x-1/2 max-w-[85vw] rounded-lg bg-neutral-900 px-3 py-2 text-left text-xs leading-relaxed text-white shadow-lg group-focus-within:block group-hover:block"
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
export function NewPurchaseButton({ lock }: { lock: { byName: string; sinceLabel: string } | null }) {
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

  if (lock) {
    // compra em andamento: o botão fica discreto, só com o cadeado fechado
    return (
      <span
        title={`Estoque travado por ${lock.byName} desde ${lock.sinceLabel}`}
        className="inline-flex h-10 cursor-default items-center gap-2 rounded-xl border border-neutral-200/70 bg-transparent px-5 text-sm font-medium text-neutral-400"
      >
        <Lock className="h-4 w-4" aria-hidden />
        Estoque travado
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={start}
        disabled={pending}
        className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-5 text-sm font-medium text-neutral-800 transition-all hover:bg-neutral-50 hover:shadow-sm disabled:opacity-60"
      >
        <LockOpen className="h-4 w-4 text-neutral-500" aria-hidden />
        {pending ? "Iniciando..." : "Novo pedido de compras"}
      </button>
      {error && <span className="text-sm text-red-600">{error}</span>}
    </>
  );
}

/** "Destravar": libera o estoque sem finalizar a compra (cancelada ou esquecida). Fica discreto, na linha de informações. */
export function UnlockLink() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm("Destravar o estoque sem finalizar a compra? Os outros usuários deixam de ver o aviso de compra em andamento.")) return;
          setError(null);
          startTransition(async () => {
            const result = await unlockPurchaseCycle();
            if (result.error) setError(result.error);
            else router.refresh();
          });
        }}
        className="text-neutral-500 underline-offset-2 hover:text-neutral-800 hover:underline disabled:opacity-60"
      >
        {pending ? "Destravando..." : "Destravar"}
      </button>
      {error && <span className="text-red-600">{error}</span>}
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
        className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-5 text-sm font-medium text-neutral-800 transition-all hover:bg-neutral-50 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white disabled:hover:shadow-none"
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

const BULK_OPTIONS: { value: PurchaseIncidentResolution; label: string }[] = [
  { value: "ainda_chega", label: "Continuar aguardando" },
  { value: "cancelar", label: "Pedido cancelado" },
  { value: "recomprar", label: "Pedido será refeito (mesmo fornecedor)" },
  { value: "trocar_fornecedor", label: "Pedido será refeito (outro fornecedor)" },
  { value: "ja_chegou", label: "Já chegou" },
];

/** a ordem das opções na lista: primeiro o que se decide sobre o pedido */
const OPTION_ORDER = BULK_OPTIONS.map((o) => o.value);

/** o que acontece com o item no Recebimento em tempo real */
const EFFECT: Record<PurchaseIncidentResolution, string> = {
  ainda_chega: "Continua no Recebimento em tempo real, com o parecer na observação.",
  cancelar: "Sai do Recebimento em tempo real.",
  recomprar: "Sai do Recebimento em tempo real e volta no Relatório de compras para o novo pedido.",
  trocar_fornecedor: "Sai do Recebimento em tempo real e volta no Relatório de compras para escolher o fornecedor.",
  ja_chegou: "Fica marcado como recebido.",
};

type Choice = { resolution?: PurchaseIncidentResolution; date: string; note?: string };

/**
 * Incidências do ciclo anterior: uma linha por incidência, com a devolutiva escolhida num menu suspenso e uma ação em
 * massa para resolver várias de uma vez. Registrar é opcional; fica guardado e alimenta o desempenho dos fornecedores.
 */
const DISMISS_KEY = "compras-incidencias-fechadas";
const DISMISS_EVENT = "compras-incidencias-fechadas-change";
function subscribeDismissed(callback: () => void) {
  window.addEventListener(DISMISS_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(DISMISS_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
function readDismissed(): string | null {
  try {
    return window.localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}
function dismissIncidents(signature: string) {
  try {
    window.localStorage.setItem(DISMISS_KEY, signature);
  } catch {
    // sem armazenamento: o card só some até recarregar
  }
  window.dispatchEvent(new Event(DISMISS_EVENT));
}

export function PurchaseIncidents({ open, resolved, today }: { open: IncidentView[]; resolved: ResolvedIncidentView[]; today: string }) {
  const router = useRouter();
  const tomorrow = addDaysISO(today, 1);
  const [choice, setChoice] = useState<Record<string, Choice>>({});
  const [bulkDate, setBulkDate] = useState(tomorrow);
  const [bulkResolution, setBulkResolution] = useState<PurchaseIncidentResolution | "">("");
  const [busy, setBusy] = useState<string | "all" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  // com tudo resolvido dá para fechar o card (x): fica fechado neste aparelho até surgir outra incidência
  const signature = resolved.map((r) => r.id).sort().join(",");
  const dismissedSignature = useSyncExternalStore(subscribeDismissed, readDismissed, () => null);

  if (open.length === 0 && resolved.length === 0) return null;
  if (open.length === 0 && dismissedSignature === signature) return null;
  const stateOf = (id: string): Choice => choice[id] ?? { date: tomorrow };
  const patch = (id: string, next: Partial<Choice>) => setChoice((cur) => ({ ...cur, [id]: { ...(cur[id] ?? { date: tomorrow }), ...next } }));
  const chosen = open.filter((i) => stateOf(i.itemId).resolution);

  function applyBulk(resolution: PurchaseIncidentResolution | "") {
    setBulkResolution(resolution);
    if (!resolution) return;
    setChoice((cur) => {
      const next = { ...cur };
      for (const i of open) if (resolutionsFor(i.kind).includes(resolution)) next[i.itemId] = { ...(cur[i.itemId] ?? { date: bulkDate }), resolution, date: bulkDate };
      return next;
    });
  }

  function changeBulkDate(date: string) {
    setBulkDate(date);
    setChoice((cur) => {
      const next = { ...cur };
      for (const i of open) if (cur[i.itemId]?.resolution === "ainda_chega") next[i.itemId] = { ...cur[i.itemId], date };
      return next;
    });
  }

  async function register(items: IncidentView[], key: string) {
    setBusy(key);
    setError(null);
    const failures: string[] = [];
    for (const i of items) {
      const s = stateOf(i.itemId);
      if (!s.resolution) continue;
      const result = await resolveIncident({
        item_id: i.itemId,
        resolution: s.resolution,
        new_expected_date: s.resolution === "ainda_chega" ? s.date : null,
        note: s.note?.trim() || null,
      });
      if (result.error) failures.push(`${i.name}: ${result.error}`);
    }
    setBusy(null);
    if (failures.length > 0) setError(failures.join(" · "));
    router.refresh();
  }

  const select =
    "h-7 rounded-md border bg-white px-1.5 text-base focus:border-orange-400 focus:outline-none sm:text-xs";

  return (
    <section className={`rounded-xl border bg-white ${open.length > 0 ? "border-orange-200" : "border-neutral-200"}`}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
        {open.length > 0 ? <AlertTriangle className="h-4 w-4 text-orange-600" /> : <CheckCircle2 className="h-4 w-4 text-green-600" />}
        <h2 className="text-sm font-semibold text-neutral-900">Incidências do ciclo anterior</h2>
        {open.length > 0 ? (
          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
            {open.length} {open.length === 1 ? "pendente" : "pendentes"}
          </span>
        ) : (
          <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-700">todas resolvidas</span>
        )}
        {open.length > 0 && <span className="text-xs text-neutral-400">Registrar é opcional: sem devolutiva, o item continua no Recebimento.</span>}
        {resolved.length > 0 && (
          <button type="button" onClick={() => setShowResolved((v) => !v)} className="ml-auto inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-800">
            {resolved.length} {resolved.length === 1 ? "resolvida" : "resolvidas"}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showResolved ? "rotate-180" : ""}`} />
          </button>
        )}
        {open.length === 0 && (
          <button
            type="button"
            onClick={() => dismissIncidents(signature)}
            aria-label="Fechar incidências"
            title="Fechar"
            className={`rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 ${resolved.length > 0 ? "" : "ml-auto"}`}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </header>

      {open.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 bg-neutral-50/70 px-4 py-1.5">
          <span className="text-xs font-medium text-neutral-500">Ações em massa</span>
          <select value={bulkResolution} onChange={(e) => applyBulk(e.target.value as PurchaseIncidentResolution | "")} aria-label="Aplicar a todas as incidências" className={`${select} border-neutral-200 text-neutral-700`}>
            <option value="">Aplicar a todas…</option>
            {BULK_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {bulkResolution === "ainda_chega" && (
            <input type="date" min={today} value={bulkDate} onChange={(e) => changeBulkDate(e.target.value)} aria-label="Nova previsão para todas" className={`${select} border-neutral-200`} />
          )}
          {chosen.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => register(chosen, "all")}
                disabled={busy !== null}
                className="inline-flex h-7 items-center gap-1.5 rounded-md bg-orange-600 px-3 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
              >
                <Check className="h-3.5 w-3.5" />
                {busy === "all" ? "Registrando..." : `Registrar ${chosen.length === open.length ? "todas" : `as escolhidas`} (${chosen.length})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setChoice({});
                  setBulkResolution("");
                }}
                disabled={busy !== null}
                className="text-xs text-neutral-500 hover:text-neutral-800"
              >
                Limpar
              </button>
            </>
          )}
        </div>
      )}

      {error && <p className="mx-4 mb-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {open.length > 0 && (
        <ul className="divide-y divide-neutral-100 border-t border-neutral-100">
          {open.map((i) => {
            const st = stateOf(i.itemId);
            return (
              <li key={i.itemId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5">
                <div className="flex min-w-0 flex-1 basis-64 items-center gap-2">
                  <span className="truncate text-[13px] font-semibold text-neutral-900" title={i.name}>
                    {i.name}
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-px text-[10px] font-semibold ${KIND_CHIP[i.kind]}`}>{KIND_LABEL[i.kind]}</span>
                  <span className="truncate text-xs text-neutral-500">
                    {i.supplierName} · {detailOf(i)}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <select
                    value={st.resolution ?? ""}
                    onChange={(e) => patch(i.itemId, { resolution: (e.target.value || undefined) as PurchaseIncidentResolution | undefined })}
                    aria-label={`Devolutiva de ${i.name}`}
                    className={`${select} w-64 ${st.resolution ? "border-orange-300 bg-orange-50 text-orange-800" : "border-neutral-200 text-neutral-500"}`}
                  >
                    <option value="">O que fazer com o pedido?</option>
                    {OPTION_ORDER.filter((r) => resolutionsFor(i.kind).includes(r)).map((r) => (
                      <option key={r} value={r}>
                        {resolutionLabel(r, i.kind)}
                      </option>
                    ))}
                  </select>
                </div>
                {st.resolution && (
                  <div className="flex basis-full flex-wrap items-center gap-1.5 pb-1">
                    {st.resolution === "ainda_chega" && (
                      <label className="flex items-center gap-1 text-xs text-neutral-500">
                        Nova previsão
                        <input type="date" min={today} value={st.date} onChange={(e) => patch(i.itemId, { date: e.target.value })} aria-label={`Nova previsão de ${i.name}`} className={`${select} border-neutral-200`} />
                      </label>
                    )}
                    <input
                      value={st.note ?? ""}
                      maxLength={300}
                      onChange={(e) => patch(i.itemId, { note: e.target.value })}
                      placeholder="Parecer (ex.: fornecedor atrasou, entrega dia 30)"
                      aria-label={`Parecer de ${i.name}`}
                      className={`${select} min-w-0 flex-1 basis-64 border-neutral-200`}
                    />
                    <button
                      type="button"
                      onClick={() => register([i], i.itemId)}
                      disabled={busy !== null || (st.resolution === "ainda_chega" && !st.date)}
                      aria-label={`Registrar devolutiva de ${i.name}`}
                      className="inline-flex h-7 items-center gap-1 rounded-md bg-orange-600 px-3 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {busy === i.itemId ? "Registrando..." : "Registrar"}
                    </button>
                    <p className="basis-full text-[11px] text-neutral-500">{EFFECT[st.resolution]}</p>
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
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-1.5 text-xs text-neutral-600">
              <span className="font-medium text-neutral-800">{r.name}</span>
              <span className={`rounded-full px-2 py-px text-[10px] font-semibold ${KIND_CHIP[r.kind]}`}>{KIND_LABEL[r.kind]}</span>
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
