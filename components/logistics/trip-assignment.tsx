"use client";

import { Truck, User } from "lucide-react";
import { useRef } from "react";
import { saveTripAssignment } from "@/app/(app)/logistica/actions";

type Option = { id: string; label: string };

const select =
  "h-7 max-w-[11rem] cursor-pointer truncate rounded-md border border-neutral-200 bg-white py-0 pl-1.5 pr-1 text-xs text-neutral-700 hover:bg-neutral-50 focus:border-neutral-300 focus:outline-none";

/** Motorista e veículo da viagem: escolher já salva (o Monitor e o app do motorista acompanham). */
export function TripAssignment({
  tripId,
  driverId,
  vehicleId,
  drivers,
  vehicles,
}: {
  tripId: string;
  driverId: string | null;
  vehicleId: string | null;
  drivers: Option[];
  vehicles: Option[];
}) {
  const form = useRef<HTMLFormElement>(null);
  const save = () => form.current?.requestSubmit();

  return (
    <form ref={form} action={saveTripAssignment} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <input type="hidden" name="trip_id" value={tripId} />
      <label className="flex items-center gap-1 text-neutral-500">
        <User className="h-3.5 w-3.5 shrink-0" />
        <select name="driver_id" defaultValue={driverId ?? ""} onChange={save} className={select} aria-label="Motorista da rota">
          <option value="">Sem motorista</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1 text-neutral-500">
        <Truck className="h-3.5 w-3.5 shrink-0" />
        <select name="vehicle_id" defaultValue={vehicleId ?? ""} onChange={save} className={select} aria-label="Veículo da rota">
          <option value="">Sem veículo</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
      </label>
    </form>
  );
}
