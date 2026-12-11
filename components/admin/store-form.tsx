"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { FormState } from "@/app/(app)/admin/lojas/actions";
import { BRAND_LABEL, parseBrand, storeFitsRoute } from "@/lib/stores/brand";
import type { DeliveryRoute, Store } from "@/lib/types/database.types";

const initialState: FormState = undefined;

export function StoreForm({
  routes,
  store,
  action,
}: {
  routes: DeliveryRoute[];
  store?: Store;
  action: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [name, setName] = useState(store?.name ?? "");
  const [routeId, setRouteId] = useState(store?.route_id ?? "");

  // rota do Café só aceita nome EC..., rota do Pão só nome EDP...; as demais rotas aceitam qualquer nome
  const fits = (route: DeliveryRoute) => !name.trim() || storeFitsRoute(name, parseBrand(route.brand));
  const selected = routes.find((r) => r.id === routeId);
  const selectedMismatch = !!selected && !fits(selected);

  return (
    <form action={formAction} className="max-w-lg space-y-4">
      {store && <input type="hidden" name="id" value={store.id} />}

      <div>
        <Label htmlFor="name">Nome da loja</Label>
        <Input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} required />
        <p className="mt-1 text-xs text-neutral-500">
          Empório do Pão: nome iniciado por <strong>EDP</strong> (ex.: EDP Beni). Empório Café: iniciado por <strong>EC</strong> (ex.: EC UFC).
        </p>
      </div>

      <div>
        <Label htmlFor="route_id">Rota</Label>
        <Select id="route_id" name="route_id" value={routeId} onChange={(e) => setRouteId(e.target.value)} required>
          <option value="" disabled>
            Selecione uma rota
          </option>
          {routes.map((route) => {
            const brand = parseBrand(route.brand);
            return (
              <option key={route.id} value={route.id} disabled={!fits(route)}>
                {route.name}
                {brand ? ` (${BRAND_LABEL[brand]})` : ""}
              </option>
            );
          })}
        </Select>
        {selectedMismatch && (
          <p className="mt-1 text-xs text-amber-700">O nome da loja não combina com a marca desta rota. Ajuste o nome ou escolha outra rota.</p>
        )}
      </div>

      {store && (
        <label className="flex items-center gap-2 text-sm text-neutral-700">
          <input type="checkbox" name="active" defaultChecked={store.active} />
          Loja ativa
        </label>
      )}

      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}

      <Button type="submit" disabled={pending}>
        {pending ? "Salvando..." : store ? "Salvar alterações" : "Cadastrar loja"}
      </Button>
    </form>
  );
}
