"use client";

import { Truck, User } from "lucide-react";
import { useState, useTransition } from "react";
import { saveCarDefaults } from "@/app/(app)/admin/rotas/actions";

type Option = { id: string; label: string };

const select =
  "h-7 max-w-[12rem] cursor-pointer truncate rounded-md border border-neutral-200 bg-white py-0 pl-1.5 pr-1 text-xs text-neutral-700 hover:bg-neutral-50 focus:border-neutral-300 focus:outline-none";

/** Motorista e veículo fixos do carro: escolher já salva. Campos controlados, sem <form> (ficam dentro da grade). */
export function CarDefaults({
  car,
  driverId,
  vehicleId,
  drivers,
  vehicles,
}: {
  car: number;
  driverId: string | null;
  vehicleId: string | null;
  drivers: Option[];
  vehicles: Option[];
}) {
  const [driver, setDriver] = useState(driverId ?? "");
  const [vehicle, setVehicle] = useState(vehicleId ?? "");
  const [pending, startTransition] = useTransition();

  function save(nextDriver: string, nextVehicle: string) {
    const data = new FormData();
    data.set("car", String(car));
    data.set("driver_id", nextDriver);
    data.set("vehicle_id", nextVehicle);
    startTransition(() => saveCarDefaults(data));
  }

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 print:hidden ${pending ? "opacity-70" : ""}`}>
      <label className="flex items-center gap-1 text-neutral-500">
        <User className="h-3.5 w-3.5 shrink-0" />
        <select
          value={driver}
          onChange={(e) => {
            setDriver(e.target.value);
            save(e.target.value, vehicle);
          }}
          className={select}
          aria-label={`Motorista fixo do Carro ${car}`}
        >
          <option value="">Sem motorista fixo</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1 text-neutral-500">
        <Truck className="h-3.5 w-3.5 shrink-0" />
        <select
          value={vehicle}
          onChange={(e) => {
            setVehicle(e.target.value);
            save(driver, e.target.value);
          }}
          className={select}
          aria-label={`Veículo fixo do Carro ${car}`}
        >
          <option value="">Sem veículo fixo</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
