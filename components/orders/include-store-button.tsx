"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PlusCircle } from "lucide-react";
import { includeStoreInDay } from "@/app/(app)/pedidos/dia/actions";

/**
 * Botão do histórico de pedidos (Osório): inclui o pedido da loja na ordem de separação daquele dia.
 * Pede confirmação, porque mexe numa entrega que pode já ter sido separada.
 */
export function IncludeStoreButton({
  storeId,
  storeName,
  deliveryDate,
  deliveryLabel,
  brand,
  label = "Incluir no pedido",
}: {
  storeId: string;
  storeName: string;
  deliveryDate: string;
  deliveryLabel: string;
  brand?: string;
  label?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  function run() {
    const ok = window.confirm(
      `Incluir o pedido de ${storeName} na ordem de separação da entrega de ${deliveryLabel}?\n\nEntram só as quantidades dessa loja (o que falta para o estoque mínimo). As outras lojas e o que já foi separado não mudam.`
    );
    if (!ok) return;
    setMessage(null);
    startTransition(async () => {
      const response = await includeStoreInDay(storeId, deliveryDate, brand);
      if (response.error || !response.result) {
        setMessage({ kind: "error", text: response.error ?? "Não foi possível incluir." });
        return;
      }
      const { products, fromAnotherDelivery } = response.result;
      setMessage({
        kind: "ok",
        text:
          products === 0
            ? "Nada a incluir: a loja estava acima do mínimo em todos os produtos."
            : `Incluído: ${products} ${products === 1 ? "produto" : "produtos"}${fromAnotherDelivery ? " (a partir do último pedido da loja)" : ""}.`,
      });
      router.refresh();
    });
  }

  return (
    <span className="mt-1.5 inline-flex flex-wrap items-center gap-2 pl-4">
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="inline-flex items-center gap-1 rounded-md border border-orange-200 bg-white px-2 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-50 disabled:opacity-60"
      >
        <PlusCircle className="h-3.5 w-3.5" />
        {pending ? "Incluindo..." : label}
      </button>
      {message && <span className={`text-xs ${message.kind === "ok" ? "text-green-700" : "text-red-600"}`}>{message.text}</span>}
    </span>
  );
}
