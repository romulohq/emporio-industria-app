"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { resolveIncident } from "@/app/(app)/compras/materias-primas/relatorio/actions";
import { addDaysISO } from "@/lib/dates";
import type { ReceivingItem } from "@/lib/compras/purchases";

type Decision = "ainda_chega" | "cancelar" | "recomprar" | "trocar_fornecedor";

const OPTIONS: { value: Decision; label: string; effect: string }[] = [
  { value: "ainda_chega", label: "Continuar aguardando", effect: "Continua aqui, com a nova data e o parecer na observação." },
  { value: "cancelar", label: "Pedido cancelado", effect: "Sai do Recebimento em tempo real." },
  { value: "recomprar", label: "Pedido será refeito (mesmo fornecedor)", effect: "Sai daqui e volta no Relatório de compras para o novo pedido." },
  { value: "trocar_fornecedor", label: "Pedido será refeito (outro fornecedor)", effect: "Sai daqui e volta no Relatório de compras para escolher o fornecedor." },
];

/** O que fazer com um item de um pedido anterior que não chegou, direto do Recebimento em tempo real. */
export function DecisionModal({
  item,
  today,
  onClose,
  onSaved,
}: {
  item: Pick<ReceivingItem, "id" | "name" | "supplierName" | "purchaseDate">;
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [decision, setDecision] = useState<Decision | null>(null);
  const [date, setDate] = useState(addDaysISO(today, 1));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!decision) return;
    setSaving(true);
    setError(null);
    try {
      const result = await resolveIncident({ item_id: item.id, resolution: decision, new_expected_date: decision === "ainda_chega" ? date : null, note: note.trim() || null });
      if (result.error) setError(result.error);
      else onSaved();
    } catch {
      setError("Sem conexão: a decisão não foi registrada.");
    }
    setSaving(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={`O que fazer com ${item.name}`}>
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-neutral-900">{item.name}</h3>
            <p className="text-sm text-neutral-500">
              {item.supplierName} · pedido de {item.purchaseDate.slice(8, 10)}/{item.purchaseDate.slice(5, 7)}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <fieldset className="mt-4 space-y-1.5">
          <legend className="mb-1 text-sm font-medium text-neutral-700">O que fazer com o pedido?</legend>
          {OPTIONS.map((o) => (
            <label key={o.value} className={`flex cursor-pointer gap-2 rounded-lg border px-3 py-2 ${decision === o.value ? "border-orange-300 bg-orange-50" : "border-neutral-200"}`}>
              <input type="radio" name="decisao" checked={decision === o.value} onChange={() => setDecision(o.value)} className="mt-1 accent-orange-600" />
              <span>
                <span className="block text-sm font-medium text-neutral-900">{o.label}</span>
                <span className="block text-xs text-neutral-500">{o.effect}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {decision === "ainda_chega" && (
          <label className="mt-3 block text-sm">
            <span className="mb-1 block font-medium text-neutral-700">Nova previsão de entrega</span>
            <input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-base sm:text-sm" />
          </label>
        )}
        <label className="mt-3 block text-sm">
          <span className="mb-1 block font-medium text-neutral-700">Parecer</span>
          <input
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ex.: fornecedor atrasou, entrega dia 30"
            className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-base sm:text-sm"
          />
        </label>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
            Voltar
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={!decision || saving || (decision === "ainda_chega" && !date)}
            className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
          >
            {saving ? "Registrando..." : "Confirmar"}
          </button>
        </div>
      </div>
    </div>
  );
}
