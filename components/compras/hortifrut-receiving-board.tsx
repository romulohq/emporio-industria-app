"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Wand2 } from "lucide-react";
import { fillHortifrutiOrderFromSuggestion, saveHortifrutiOrder } from "@/app/(app)/compras/hortifrut/recebimento/actions";
import { parseQuantity } from "@/lib/compras/stock-materials";
import { DELIVERY_LABEL, deliveryState, type DeliveryState } from "@/lib/hortifruti/receiving";

export type OrderRow = { id: string; name: string; unit: string; ordered: number | null; received: number | null };
type Field = "ordered" | "received";

const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
const brDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const hasContent = (r: OrderRow) => (r.ordered !== null && r.ordered > 0) || (r.received !== null && r.received > 0);

const STATE_STYLE: Record<Exclude<DeliveryState, "vazio">, string> = {
  aguardando: "bg-neutral-100 text-neutral-700",
  recebido: "bg-green-50 text-green-800",
  menos: "bg-amber-100 text-amber-800",
  mais: "bg-amber-100 text-amber-800",
  faltou: "bg-red-50 text-red-700",
  sem_pedido: "bg-amber-100 text-amber-800",
};

/** Recebimento do hortifrut: numa ficha por data, o que foi pedido e o que chegou de cada item. */
export function HortifrutReceivingBoard({ date, today, rows, pendingDates }: { date: string; today: string; rows: OrderRow[]; pendingDates: string[] }) {
  const router = useRouter();
  // cópia local para a tela mudar na hora; quando chegam dados novos do servidor, ela é refeita a partir deles
  const [local, setLocal] = useState(rows);
  const [prevRows, setPrevRows] = useState(rows);
  if (prevRows !== rows) {
    setPrevRows(rows);
    setLocal(rows);
  }
  // abre mostrando só o pedido (para conferir a entrega); sem pedido ainda, mostra a lista toda para montar
  const [onlyOrdered, setOnlyOrdered] = useState(() => rows.some(hasContent));
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const states = local.map((r) => deliveryState(r.ordered, r.received));
  const ordered = local.filter((r) => r.ordered !== null && r.ordered > 0).length;
  const waiting = local.filter((r, i) => states[i] === "aguardando");
  const different = states.filter((s) => s === "menos" || s === "mais" || s === "faltou" || s === "sem_pedido").length;
  const visible = onlyOrdered ? local.filter(hasContent) : local;

  async function save(field: Field, entries: { id: string; quantity: number | null }[]): Promise<boolean> {
    const before = local;
    const next = new Map(entries.map((e) => [e.id, e.quantity]));
    setLocal((cur) => cur.map((r) => (next.has(r.id) ? { ...r, [field]: next.get(r.id) ?? null } : r)));
    setError(null);
    setMessage(null);
    try {
      const result = await saveHortifrutiOrder({ date, field, entries: entries.map((e) => ({ raw_material_id: e.id, quantity: e.quantity })) });
      if (result.error) throw new Error(result.error);
      return true;
    } catch (e) {
      setLocal(before);
      setError(e instanceof Error && e.message ? e.message : "Sem conexão: a alteração não foi salva.");
      return false;
    }
  }

  async function fillSuggestion() {
    setBusy(true);
    setError(null);
    setMessage(null);
    const result = await fillHortifrutiOrderFromSuggestion(date);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setMessage(result.saved ? `${result.saved} item(ns) preenchido(s) com a sugestão. Confira e ajuste o que precisar.` : "A Solicitação não tem nada novo para pedir.");
    router.refresh();
  }

  const goTo = (d: string) => router.push(`/compras/hortifrut/recebimento?data=${d}`);
  const secondary = "inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-neutral-600">
          Pedido do dia
          <input type="date" value={date} onChange={(e) => e.target.value && goTo(e.target.value)} className="rounded-md border border-neutral-300 px-2 py-1 text-sm text-neutral-900" />
        </label>
        {date !== today && (
          <button type="button" onClick={() => goTo(today)} className={secondary}>
            Pedido de hoje
          </button>
        )}
        {pendingDates.map((d) => (
          <button key={d} type="button" onClick={() => goTo(d)} className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100">
            Falta receber de {brDate(d)}
          </button>
        ))}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {date === today && (
            <button type="button" onClick={fillSuggestion} disabled={busy} className={secondary}>
              <Wand2 className="h-4 w-4" />
              {busy ? "Preenchendo..." : "Usar sugestão da Solicitação"}
            </button>
          )}
          {waiting.length > 0 && (
            <button
              type="button"
              onClick={() => save("received", waiting.map((r) => ({ id: r.id, quantity: r.ordered })))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-green-300 bg-green-50 px-3 py-1.5 text-sm font-medium text-green-800 hover:bg-green-100"
            >
              <Check className="h-4 w-4" />
              Receber tudo
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-neutral-600">
          <b className="tabular-nums">{ordered}</b> pedido(s) · <b className="tabular-nums">{waiting.length}</b> aguardando · <b className="tabular-nums">{different}</b> com diferença
        </p>
        <div className="flex gap-1">
          {[
            { only: true, label: "Só o pedido" },
            { only: false, label: "Todos os itens" },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              onClick={() => setOnlyOrdered(o.only)}
              aria-pressed={onlyOrdered === o.only}
              className={`rounded-full border px-3 py-1 text-sm ${onlyOrdered === o.only ? "border-orange-500 bg-orange-50 font-semibold text-orange-700" : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {message && <p className="text-sm text-green-700">{message}</p>}

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-2">Hortifrut</th>
              <th className="px-2 py-2">Pedido</th>
              <th className="px-2 py-2">Recebido</th>
              <th className="px-2 py-2">Un.</th>
              <th className="px-4 py-2">Situação</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const state = deliveryState(row.ordered, row.received);
              return (
                <tr key={row.id} className="border-t border-neutral-100">
                  <td className="px-4 py-1.5 font-medium text-neutral-800">{row.name}</td>
                  <td className="px-2 py-1.5">
                    <QuantityInput field="ordered" value={row.ordered} label={`Pedido de ${row.name}`} onSave={(q) => save("ordered", [{ id: row.id, quantity: q }])} onInvalid={setError} />
                  </td>
                  <td className="px-2 py-1.5">
                    <QuantityInput field="received" value={row.received} label={`Recebido de ${row.name}`} onSave={(q) => save("received", [{ id: row.id, quantity: q }])} onInvalid={setError} />
                  </td>
                  <td className="px-2 py-1.5 text-neutral-500">{row.unit}</td>
                  <td className="px-4 py-1.5">
                    {state !== "vazio" && (
                      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${STATE_STYLE[state]}`}>
                        {DELIVERY_LABEL[state]}
                        {(state === "menos" || state === "mais") && ` (${state === "menos" ? "-" : "+"}${fmt(Math.abs((row.received ?? 0) - (row.ordered ?? 0)))})`}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-neutral-500">
                  Nenhum item pedido nesta data. Escolha “Todos os itens” para montar o pedido.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-neutral-500">As quantidades são salvas ao sair do campo (ou com Enter). Recebido em branco = ainda aguardando; 0 = não veio.</p>
    </div>
  );
}

/** Campo de quantidade que salva ao sair; acompanha o que outra pessoa salvou, menos enquanto se digita nele. */
function QuantityInput({
  field,
  value,
  label,
  onSave,
  onInvalid,
}: {
  field: Field;
  value: number | null;
  label: string;
  onSave: (quantity: number | null) => Promise<boolean>;
  onInvalid: (message: string) => void;
}) {
  const saved = value === null ? "" : String(value).replace(".", ",");
  const [text, setText] = useState(saved);
  const [prev, setPrev] = useState(saved);
  const [focused, setFocused] = useState(false);
  if (prev !== saved) {
    setPrev(saved);
    if (!focused) setText(saved);
  }

  async function commit() {
    setFocused(false);
    if (text.trim() === saved) return;
    const quantity = text.trim() === "" ? null : parseQuantity(text);
    if (text.trim() !== "" && quantity === null) {
      onInvalid("Quantidade inválida.");
      setText(saved);
      return;
    }
    if (quantity === value) {
      setText(saved);
      return;
    }
    if (!(await onSave(quantity))) setText(saved);
  }

  return (
    <input
      value={text}
      inputMode="decimal"
      aria-label={label}
      data-column={field}
      onFocus={() => setFocused(true)}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        // Enter desce na mesma coluna
        const column = [...document.querySelectorAll<HTMLInputElement>(`input[data-column="${field}"]`)];
        const next = column[column.indexOf(e.currentTarget) + 1];
        if (next) {
          next.focus();
          next.select();
        } else e.currentTarget.blur();
      }}
      className="w-24 rounded-md border border-neutral-300 px-2 py-1 text-right text-base tabular-nums focus:border-orange-500 focus:outline-none sm:text-sm"
    />
  );
}
