"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deletePurchaseBatch } from "@/app/(app)/compras/materias-primas/historico/actions";

/** Lixeira da compra no Histórico de pedidos: exclui a compra e limpa os itens dela do Recebimento em tempo real. */
export function DeleteBatchButton({ batchId, label, itemCount }: { batchId: string; label: string; itemCount: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function remove(e: React.MouseEvent) {
    // fica dentro do cabeçalho que abre/fecha a compra: não deve abrir nem fechar
    e.preventDefault();
    e.stopPropagation();
    const ok = window.confirm(
      `Excluir a ${label}?\n\n${itemCount} ${itemCount === 1 ? "item sai" : "itens saem"} do Recebimento em tempo real e do Histórico. Isso não pode ser desfeito.`
    );
    if (!ok) return;
    setError(null);
    startTransition(async () => {
      const result = await deletePurchaseBatch({ batch_id: batchId });
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <span className="flex shrink-0 items-center gap-2">
      {error && <span className="max-w-48 text-xs text-red-600">{error}</span>}
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        aria-label={`Excluir a ${label}`}
        title="Excluir esta compra"
        className="rounded-md p-1.5 text-neutral-300 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </span>
  );
}
