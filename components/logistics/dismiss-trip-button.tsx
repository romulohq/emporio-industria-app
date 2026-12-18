"use client";

import { Trash2 } from "lucide-react";
import { dismissTrip } from "@/app/(app)/logistica/actions";

/** Lixeira da rota padrão do dia (só para administrador): tira a rota deste dia, depois de confirmar. */
export function DismissTripButton({ tripId, name, hasProgress }: { tripId: string; name: string; hasProgress: boolean }) {
  async function handle(formData: FormData) {
    const warning = hasProgress ? " Essa rota já tem andamento (saída ou paradas marcadas), que também será apagado." : "";
    if (window.confirm(`Tirar "${name}" deste dia?${warning} Vale só para hoje: a rota padrão cadastrada em Rotas não muda e volta nos próximos dias.`)) {
      await dismissTrip(formData);
    }
  }

  return (
    <form action={handle}>
      <input type="hidden" name="trip_id" value={tripId} />
      <button
        type="submit"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
        title="Tirar esta rota deste dia (não vai rodar hoje)"
        aria-label={`Tirar ${name} deste dia`}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </form>
  );
}
