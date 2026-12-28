"use client";

import { useCallback, useState } from "react";
import { ChevronDown, ChevronRight, Printer, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { SheetPrint } from "@/components/orders/sheet-print";
import type { ResponseSheet } from "@/lib/orders/response-sheet";

export type ResponseItem = {
  reportId: string;
  storeId: string;
  productId: string;
  code: string | null;
  productName: string;
  sectorName: string;
  unit: string;
  quantity: number;
  minQuantity: number | null;
  toProduce: number | null;
};

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Imprime um envio (loja, data e os produtos com quantidade informada, mínimo e a produzir) num documento à parte. */
function printSession(storeName: string, createdAt: string, items: ResponseItem[]) {
  const lines = items
    .map((i) => {
      const produce = i.toProduce === null ? "—" : `${i.toProduce} ${i.unit}`;
      const min = i.minQuantity === null ? "—" : `${i.minQuantity} ${i.unit}`;
      return `<tr><td>${esc(i.sectorName)}</td><td>${esc(i.productName)}</td><td class="q">${esc(`${i.quantity} ${i.unit}`)}</td><td class="q">${esc(min)}</td><td class="q"><b>${esc(produce)}</b></td></tr>`;
    })
    .join("");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Envio de ${esc(storeName)}</title><style>
    body{font-family:Arial,sans-serif;color:#171717;margin:24px;font-size:12px}
    h1{font-size:18px;margin:0 0 2px}.d{color:#737373;margin:0 0 16px}
    table{width:100%;border-collapse:collapse}th{text-align:left;font-size:10px;text-transform:uppercase;color:#737373;border-bottom:2px solid #171717;padding:4px 2px}
    td{padding:4px 2px;border-bottom:1px solid #e5e5e5}.q{text-align:right;white-space:nowrap}th.q{text-align:right}
  </style></head><body><h1>${esc(storeName)}</h1><p class="d">Envio de ${esc(createdAt)} · ${items.length} ${items.length === 1 ? "produto" : "produtos"}</p>
  <table><thead><tr><th>Setor</th><th>Produto</th><th class="q">Qtd. informada</th><th class="q">Estoque mínimo</th><th class="q">A produzir</th></tr></thead><tbody>${lines}</tbody></table></body></html>`;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  win.focus();
  win.print();
  setTimeout(() => frame.remove(), 60_000);
}

export function ResponseSessionRow({
  storeName,
  createdAt,
  items,
  selected,
  onToggleSelected,
  onDelete,
  busy,
  canDelete = true,
  separating = false,
  sheet,
}: {
  storeName: string;
  createdAt: string;
  items: ResponseItem[];
  selected: boolean;
  onToggleSelected: () => void;
  onDelete: () => void;
  busy: boolean;
  canDelete?: boolean;
  /** Osório: "a separar" no lugar de "a produzir" */
  separating?: boolean;
  /** Osório: folha no formato do romaneio; sem ela, imprime a lista simples */
  sheet?: ResponseSheet;
}) {
  const [open, setOpen] = useState(false);
  // cada impressão da folha é uma montagem nova (0 = nada imprimindo)
  const [printRun, setPrintRun] = useState(0);
  const donePrinting = useCallback(() => setPrintRun(0), []);

  function print() {
    if (!sheet) printSession(storeName, createdAt, items);
    else if (sheet.items.length === 0) window.alert("Nada a separar neste envio: tudo está no mínimo ou acima.");
    else setPrintRun((n) => n + 1);
  }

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
          <button
            type="button"
            onClick={print}
            aria-label={`Imprimir envio de ${storeName} em ${createdAt}`}
            title="Imprimir este envio"
            className="ml-3 inline-flex h-7 w-7 items-center justify-center rounded-md align-middle text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
          >
            <Printer className="h-4 w-4" />
          </button>
          {sheet && printRun > 0 && <SheetPrint key={printRun} sheet={sheet} onDone={donePrinting} />}
          {canDelete && (
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              aria-label={`Excluir envio de ${storeName} em ${createdAt}`}
              title="Excluir este envio"
              className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-md align-middle text-neutral-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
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
                  <th className="py-1 pr-4">{separating ? "A separar" : "A produzir"}</th>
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
