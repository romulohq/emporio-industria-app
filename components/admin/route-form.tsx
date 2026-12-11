"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { createRoute, type FormState } from "@/app/(app)/admin/rotas/actions";
import { BRANDS, type Brand } from "@/lib/stores/brand";
import type { ProductionUnit } from "@/lib/types/database.types";

const initialState: FormState = undefined;

export function RouteForm({
  units,
  defaultUnitId,
  defaultBrand,
}: {
  units: ProductionUnit[];
  defaultUnitId?: string;
  defaultBrand?: Brand;
}) {
  const [state, formAction, pending] = useActionState(createRoute, initialState);
  const [unitId, setUnitId] = useState(defaultUnitId ?? units[0]?.id ?? "");
  const isOsorio = units.find((u) => u.id === unitId)?.slug === "osorio-de-paiva";

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      <div className="min-w-48 flex-1">
        <label className="mb-1 block text-sm font-medium text-neutral-700" htmlFor="name">
          Nova rota
        </label>
        <Input id="name" name="name" placeholder="Ex: Rota 03" required />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-neutral-700" htmlFor="unit_id">
          Unidade
        </label>
        <Select id="unit_id" name="unit_id" value={unitId} onChange={(e) => setUnitId(e.target.value)} required>
          {units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </Select>
      </div>
      {isOsorio && (
        <div>
          <label className="mb-1 block text-sm font-medium text-neutral-700" htmlFor="brand">
            Marca
          </label>
          <Select id="brand" name="brand" defaultValue={defaultBrand ?? "pao"} required>
            {BRANDS.map((b) => (
              <option key={b.key} value={b.key}>
                {b.label}
              </option>
            ))}
          </Select>
        </div>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Criando..." : "Criar rota"}
      </Button>
      {state?.error && <p className="w-full text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
