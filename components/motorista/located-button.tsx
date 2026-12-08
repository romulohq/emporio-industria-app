"use client";

import { useState } from "react";
import { checkIn, confirmDelivery, startTrip } from "@/app/motorista/actions";
import { getPosition } from "./geo-client";

type Props =
  | { kind: "start"; tripId: string; className?: string; style?: React.CSSProperties; children: React.ReactNode }
  | { kind: "checkin" | "confirm"; stopId: string; className?: string; style?: React.CSSProperties; children: React.ReactNode };

/**
 * Botão grande do app do motorista que, ao tocar, pega a localização do celular e grava junto com a ação
 * (partida, check-in ou confirmação). Sem permissão ou sem sinal, a ação vale do mesmo jeito, só sem o local.
 */
export function LocatedButton(props: Props) {
  const [step, setStep] = useState<"idle" | "locating" | "sending">("idle");

  async function run() {
    if (step !== "idle") return;
    setStep("locating");
    const point = await getPosition();
    setStep("sending");
    try {
      if (props.kind === "start") await startTrip(props.tripId, point);
      else if (props.kind === "checkin") await checkIn(props.stopId, point);
      else await confirmDelivery(props.stopId, point);
    } finally {
      setStep("idle");
    }
  }

  return (
    <button
      type="button"
      onClick={run}
      disabled={step !== "idle"}
      style={props.style}
      className={`h-14 w-full rounded-xl text-base font-bold tracking-wide transition active:scale-[0.99] disabled:opacity-60 ${props.className ?? ""}`}
    >
      {step === "locating" ? "Pegando a localização…" : step === "sending" ? "Enviando…" : props.children}
    </button>
  );
}
