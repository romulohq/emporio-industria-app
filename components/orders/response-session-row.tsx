"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type ResponseItem = {
  reportId: string;
  storeId: string;
  productId: string;
  productName: string;
  sectorName: string;
  unit: string;
  quantity: number;
  minQuantity: number | null;
  toProduce: number | null;
};

export function ResponseSessionRow({
  storeName,
  createdAt,
  items,
  selected,
  onToggleSelected,
  onDelete,
  busy,
  canDelete = true,
}: {
  storeName: string;
  createdAt: string;
  items: ResponseItem[];
  selected: boolean;
  onToggleSelected: () => void;
  onDelete: () => void;
  busy: boolean;
  canDelete?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <tr className={cn("border-t border-neutral-100", selected && "bg-orange-50/50")}>
        {canDelete && (
          <td className="w-10 px-4 py-2">
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggleSelected}
              aria-label={`Selecionar envio de ${storeName} em ${createdAt}`}
              className="h-4 w-4 cursor-pointer accent-orange-600"
            />
          </td>
        )}
        <td className="px-4 py-2 text-neutral-500">{createdAt}</td>
        <td className="px-4 py-2 font-medium text-neutral-900">{storeName}</td>
        <td className="px-4 py-2 text-neutral-500">
          {items.length} {items.length === 1 ? "produto" : "produtos"}
        </td>
        <td className="px-4 py-2 text-right">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-sm font-medium text-orange-600 hover:underline"
          >
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            {open ? "Ocultar detalhes" : "Ver detalhes"}
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              aria-label={`Excluir envio de ${storeName} em ${createdAt}`}
              title="Excluir este envio"
              className="ml-3 inline-flex h-7 w-7 items-center justify-center rounded-md align-middle text-neutral-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </td>
      </tr>

      {open && (
        <tr>
          <td colSpan={5} className="bg-neutral-50 px-4 py-3">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-neutral-500">
                <tr>
                  <th className="py-1 pr-4">Setor</th>
                  <th className="py-1 pr-4">Produto</th>
                  <th className="py-1 pr-4">Qtd. informada</th>
                  <th className="py-1 pr-4">Estoque mínimo</th>
                  <th className="py-1 pr-4">A produzir</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.reportId} className={cn("border-t border-neutral-200")}>
                    <td className="py-1.5 pr-4">{item.sectorName}</td>
                    <td className="py-1.5 pr-4">{item.productName}</td>
                    <td className="py-1.5 pr-4">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-1.5 pr-4 text-neutral-500">
                      {item.minQuantity === null ? "—" : `${item.minQuantity} ${item.unit}`}
                    </td>
                    <td className="py-1.5 pr-4">
                      {item.toProduce === null ? (
                        "—"
                      ) : item.toProduce > 0 ? (
                        <span className="font-semibold text-red-600">
                          {item.toProduce} {item.unit}
                        </span>
                      ) : (
                        <span className="text-green-700">0 {item.unit}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </td>
        </tr>
      )}
    </>
  );
}
