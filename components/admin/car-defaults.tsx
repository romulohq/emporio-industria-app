"use client";

import { Truck, User } from "lucide-react";
import { useState, useTransition } from "react";
import { saveCarDefaults } from "@/app/(app)/admin/rotas/actions";

type Option = { id: string; label: string };

const chip =
  "flex items-center gap-2 rounded-full border border-neutral-200 bg-neutral-50/70 py-1 pl-3 pr-2 text-neutral-400 transition hover:border-neutral-300 hover:bg-white focus-within:border-[#6b5be6] focus-within:bg-white";
const select = "max-w-[12rem] cursor-pointer truncate border-0 bg-transparent p-0 text-xs font-medium text-neutral-800 focus:outline-none";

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
    <div className={`flex flex-wrap items-center gap-2 print:hidden ${pending ? "opacity-70" : ""}`}>
      <label className={chip}>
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
      <label className={chip}>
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
