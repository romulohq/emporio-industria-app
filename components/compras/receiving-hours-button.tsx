"use client";

import { useEffect, useState } from "react";
import { Clock, X } from "lucide-react";
import { saveReceivingHours } from "@/app/(app)/compras/materias-primas/relatorio/actions";
import { MAX_RECEIVING_HOURS, type ReceivingHours } from "@/lib/compras/receiving-hours";
import { formatDateTime } from "@/lib/format/labels";

/** Reloginho do Relatório de compras: abre o rodapé do pedido impresso (dados da fábrica e horários de recebimento). */
export function ReceivingHoursButton({ hours }: { hours: ReceivingHours }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Rodapé do pedido: dados da fábrica e horários de recebimento"
        aria-label="Rodapé do pedido: dados da fábrica e horários de recebimento"
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-500 hover:bg-neutral-50 hover:text-orange-600"
      >
        <Clock className="h-4 w-4" />
      </button>
      {open && <HoursModal hours={hours} onClose={() => setOpen(false)} />}
    </>
  );
}

function HoursModal({ hours, onClose }: { hours: ReceivingHours; onClose: () => void }) {
  const [text, setText] = useState(hours.text);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const result = await saveReceivingHours({ text });
      if (result.error) throw new Error(result.error);
      onClose();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Sem conexão: o rodapé não foi salvo.");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Rodapé do pedido">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-neutral-900">Rodapé do pedido</h3>
            <p className="text-sm text-neutral-500">Dados da fábrica e horários: saem na impressão, embaixo de cada fornecedor.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <label className="mt-4 block text-sm">
          <span className="mb-1 block font-medium text-neutral-700">Texto do rodapé</span>
          <textarea
            value={text}
            rows={7}
            maxLength={MAX_RECEIVING_HOURS}
            autoFocus
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-base focus:border-orange-500 focus:outline-none sm:text-sm"
          />
          <span className="mt-1 block text-xs text-neutral-500">O que estiver entre *asteriscos* sai em negrito. Deixe em branco para não imprimir rodapé.</span>
        </label>

        {hours.updatedAt && (
          <p className="mt-3 text-xs text-neutral-500">
            Última atualização: {formatDateTime(hours.updatedAt)}
            {hours.updatedBy ? ` por ${hours.updatedBy}` : ""}
          </p>
        )}
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
            Cancelar
          </button>
          <button type="button" onClick={save} disabled={saving} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60">
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
