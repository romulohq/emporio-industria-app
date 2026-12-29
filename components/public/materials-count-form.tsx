"use client";

import { useActionState, useState } from "react";
import type { MaterialsSubmitState } from "@/app/contar-materias/[token]/actions";
import { groupMaterials } from "@/lib/compras/stock-materials";
import { CounterNameField } from "@/components/public/counter-name-field";

export type PublicMaterial = { id: string; name: string; groupName: string; unit: string; position: number; quantity: number | null };

/** Formulário do celular da contagem de matérias-primas (abre pelo link público, sem login). */
export function MaterialsPublicForm({
  materials,
  action,
}: {
  materials: PublicMaterial[];
  action: (state: MaterialsSubmitState, formData: FormData) => Promise<MaterialsSubmitState>;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  // campos controlados: depois do envio o formulário do React volta ao valor inicial; assim o que foi digitado fica na tela
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(materials.map((m) => [m.id, m.quantity === null ? "" : String(m.quantity).replace(".", ",")]))
  );
  const groups = groupMaterials(materials);

  return (
    <form action={formAction} className="space-y-4">
      <CounterNameField />
      {groups.map((group) => (
        <section key={group.groupName}>
          <h2 className="mb-1.5 px-1 text-xs font-bold uppercase tracking-wide text-neutral-500">{group.groupName}</h2>
          <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white">
            {group.rows.map((m) => (
              <label key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-base text-neutral-900">{m.name}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <input
                    name={`qty_${m.id}`}
                    inputMode="decimal"
                    value={values[m.id] ?? ""}
                    onChange={(e) => setValues((prev) => ({ ...prev, [m.id]: e.target.value }))}
                    placeholder="0"
                    aria-label={`Quantidade de ${m.name}`}
                    className="w-24 rounded-lg border border-neutral-300 px-3 py-2 text-right text-base tabular-nums focus:border-orange-500 focus:outline-none"
                  />
                  <span className="w-10 text-sm text-neutral-500">{m.unit}</span>
                </span>
              </label>
            ))}
          </div>
        </section>
      ))}
      {materials.length === 0 && <p className="rounded-xl border border-neutral-200 bg-white px-4 py-6 text-sm text-neutral-500">Nenhum item cadastrado.</p>}

      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state?.success && (
        <p className="rounded-lg bg-green-50 px-4 py-3 text-sm font-medium text-green-800">
          Contagem enviada ({state.saved} {state.saved === 1 ? "item" : "itens"}). Obrigado!
        </p>
      )}

      <div className="fixed inset-x-0 bottom-0 border-t border-neutral-200 bg-white/95 px-4 py-3 backdrop-blur">
        <button
          type="submit"
          disabled={pending}
          className="mx-auto block w-full max-w-md rounded-xl bg-orange-600 px-4 py-3 text-base font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
        >
          {pending ? "Enviando..." : "Enviar contagem"}
        </button>
      </div>
    </form>
  );
}
