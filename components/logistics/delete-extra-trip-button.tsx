"use client";

import { Trash2 } from "lucide-react";
import { deleteExtraTrip } from "@/app/(app)/logistica/actions";

/** Exclui a rota extra do dia, depois de confirmar (as paradas dela se perdem). */
export function DeleteExtraTripButton({ tripId, name }: { tripId: string; name: string }) {
  async function handle(formData: FormData) {
    if (window.confirm(`Excluir "${name}"? As paradas e o andamento dessa rota extra serão apagados. As rotas fixas não mudam.`)) {
      await deleteExtraTrip(formData);
    }
  }

  return (
    <form action={handle}>
      <input type="hidden" name="trip_id" value={tripId} />
      <button
        type="submit"
        className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-neutral-200 bg-white px-2 text-xs font-medium text-neutral-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
        title="Excluir esta rota extra"
      >
        <Trash2 className="h-3.5 w-3.5" />
        Excluir rota extra
      </button>
    </form>
  );
}
