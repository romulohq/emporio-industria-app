"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setSupplierLeadDays } from "@/app/(app)/compras/materias-primas/desempenho/actions";

/** "Usar N dias": grava o prazo sugerido como o prazo padrão do fornecedor. */
export function ApplyLeadDaysButton({ supplierId, days, name }: { supplierId: string; days: number; name: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await setSupplierLeadDays(supplierId, days);
            if (result.error) setError(result.error);
            else router.refresh();
          });
        }}
        aria-label={`Usar ${days} ${days === 1 ? "dia" : "dias"} como prazo padrão de ${name}`}
        className="rounded-full border border-orange-300 bg-orange-50 px-2.5 py-0.5 text-xs font-medium text-orange-700 hover:bg-orange-100 disabled:opacity-60"
      >
        {pending ? "Salvando..." : `Usar ${days} ${days === 1 ? "dia" : "dias"}`}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}
