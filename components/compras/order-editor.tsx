"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Pencil, Plus, X } from "lucide-react";
import { addOrderItem, updateOrderItem } from "@/app/(app)/compras/materias-primas/relatorio/actions";
import { STATUS_LABEL } from "@/lib/compras/purchases";
import type { PurchaseStatus } from "@/lib/types/database.types";

export type OrderItemView = {
  id: string;
  materialId: string | null;
  name: string;
  supplierId: string | null;
  supplierName: string;
  quantity: number | null;
  unit: string | null;
  status: PurchaseStatus;
};
export type OrderMaterialOption = { id: string; name: string; unit: string; supplierIds: string[] };
export type OrderSupplierOption = { id: string; name: string };

const STATUS_CHIP: Record<PurchaseStatus, string> = {
  aguardando: "bg-amber-50 text-amber-800",
  recebido: "bg-green-50 text-green-700",
  faltou: "bg-red-50 text-red-700",
};

/** Os três pontinhos ao lado de "Finalizar compras": editar o pedido já enviado ao Recebimento. */
export function OrderMenu({ items, materials, suppliers, canEditQuantity }: { items: OrderItemView[]; materials: OrderMaterialOption[]; suppliers: OrderSupplierOption[]; canEditQuantity: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        aria-label="Mais opções do pedido"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-600 transition-all hover:bg-neutral-50 hover:shadow-sm"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {menuOpen && (
        <>
          <button type="button" aria-label="Fechar menu" className="fixed inset-0 z-20 cursor-default" onClick={() => setMenuOpen(false)} />
          <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-56 rounded-lg border border-neutral-200 bg-white p-1 shadow-lg">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setEditing(true);
              }}
              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-neutral-800 hover:bg-neutral-50"
            >
              <Pencil className="h-4 w-4 text-neutral-500" />
              Editar pedido
              <span className="ml-auto text-xs text-neutral-400">{items.length}</span>
            </button>
          </div>
        </>
      )}
      {editing && <OrderEditor items={items} materials={materials} suppliers={suppliers} canEditQuantity={canEditQuantity} onClose={() => setEditing(false)} />}
    </div>
  );
}

function OrderEditor({
  items,
  materials,
  suppliers,
  canEditQuantity,
  onClose,
}: {
  items: OrderItemView[];
  materials: OrderMaterialOption[];
  suppliers: OrderSupplierOption[];
  canEditQuantity: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [materialId, setMaterialId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [pendingAdd, setPendingAdd] = useState(false);
  const lastSaved = useRef(new Map(items.map((i) => [i.id, i.quantity])));

  const inOrder = useMemo(() => new Set(items.map((i) => i.materialId).filter(Boolean) as string[]), [items]);
  const groups = useMemo(() => {
    const map = new Map<string, OrderItemView[]>();
    for (const i of items) map.set(i.supplierName, [...(map.get(i.supplierName) ?? []), i]);
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [items]);
  const available = materials.filter((m) => !inOrder.has(m.id));
  const chosen = materials.find((m) => m.id === materialId) ?? null;
  const linked = chosen ? suppliers.filter((s) => chosen.supplierIds.includes(s.id)) : [];
  const otherSuppliers = chosen ? suppliers.filter((s) => !chosen.supplierIds.includes(s.id)) : suppliers;

  function saveQuantity(item: OrderItemView, raw: string) {
    const value = raw.trim() === "" ? null : Number(raw.replace(",", "."));
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      setError("Informe uma quantidade válida.");
      return;
    }
    if ((lastSaved.current.get(item.id) ?? null) === value) return;
    setError(null);
    setSavingId(item.id);
    startTransition(async () => {
      const result = await updateOrderItem({ item_id: item.id, quantity: value });
      setSavingId(null);
      if (result.error) setError(result.error);
      else {
        lastSaved.current.set(item.id, value);
        router.refresh();
      }
    });
  }

  async function add() {
    if (!materialId || !supplierId) {
      setError("Escolha o produto e o fornecedor.");
      return;
    }
    const value = quantity.trim() === "" ? null : Number(quantity.replace(",", "."));
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      setError("Informe uma quantidade válida.");
      return;
    }
    setError(null);
    setPendingAdd(true);
    const result = await addOrderItem({ material_id: materialId, supplier_id: supplierId, quantity: value });
    setPendingAdd(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setAdding(false);
    setMaterialId("");
    setSupplierId("");
    setQuantity("");
    router.refresh();
  }

  const field = "rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-base focus:border-orange-500 focus:outline-none sm:text-sm";

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8" role="dialog" aria-modal="true" aria-label="Editar pedido">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl">
        <header className="flex items-center justify-between gap-3 border-b border-neutral-100 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-neutral-900">Editar pedido</h2>
            <p className="text-xs text-neutral-500">
              {canEditQuantity ? "Mude a quantidade de um item ou inclua" : "Só quem tem permissão altera as quantidades. Você pode incluir"} um produto que não estava no pedido. O Recebimento em tempo real acompanha.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100">
            <X className="h-5 w-5" />
          </button>
        </header>

        {error && <p className="mx-5 mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="max-h-[55vh] overflow-y-auto px-5 py-3">
          {groups.map(([supplier, list]) => (
            <section key={supplier} className="mb-3">
              <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{supplier}</h3>
              <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200">
                {list.map((i) => (
                  <li key={i.id} className="flex items-center gap-2 px-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-neutral-800">{i.name}</span>
                    <span className={`hidden rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline ${STATUS_CHIP[i.status]}`}>{STATUS_LABEL[i.status]}</span>
                    <input
                      defaultValue={i.quantity === null ? "" : String(i.quantity).replace(".", ",")}
                      onBlur={(e) => saveQuantity(i, e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      inputMode="decimal"
                      disabled={!canEditQuantity}
                      placeholder="qtd"
                      aria-label={`Quantidade de ${i.name}`}
                      className={`${field} w-24 text-right tabular-nums disabled:bg-neutral-100 disabled:text-neutral-500 ${savingId === i.id ? "opacity-60" : ""}`}
                    />
                    <span className="w-8 text-xs text-neutral-500">{i.unit ?? ""}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {items.length === 0 && <p className="py-6 text-center text-sm text-neutral-500">Ainda não há itens neste pedido.</p>}
        </div>

        <footer className="border-t border-neutral-100 px-5 py-3">
          {adding ? (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={materialId}
                onChange={(e) => {
                  setMaterialId(e.target.value);
                  setSupplierId("");
                }}
                className={`${field} min-w-48 flex-1`}
                aria-label="Produto"
              >
                <option value="">Produto…</option>
                {available.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={`${field} min-w-40`} aria-label="Fornecedor" disabled={!materialId}>
                <option value="">Fornecedor…</option>
                {linked.length > 0 && (
                  <optgroup label="Fornecem este item">
                    {linked.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label={linked.length > 0 ? "Outros fornecedores" : "Fornecedores"}>
                  {otherSuppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
              </select>
              <input value={quantity} onChange={(e) => setQuantity(e.target.value)} inputMode="decimal" placeholder={chosen ? `qtd (${chosen.unit})` : "qtd"} aria-label="Quantidade" className={`${field} w-28 text-right`} />
              <button
                type="button"
                onClick={add}
                disabled={pendingAdd}
                className="rounded-lg bg-orange-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
              >
                {pendingAdd ? "Incluindo..." : "Incluir"}
              </button>
              <button type="button" onClick={() => setAdding(false)} className="text-sm text-neutral-500 hover:text-neutral-800">
                Cancelar
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
              <Plus className="h-4 w-4" />
              Incluir produto
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
