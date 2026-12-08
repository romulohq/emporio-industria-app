"use client";

import { MapPin, MapPinOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { sendPosition } from "@/app/motorista/actions";

const SEND_EVERY_MS = 30_000;

type Status = "starting" | "on" | "denied" | "unsupported";

/**
 * Enquanto a viagem está em andamento e o app está aberto, manda a posição do celular a cada ~30 segundos
 * para a logística acompanhar. Mantém a tela acesa (quando o celular deixa) para o GPS não parar.
 * O navegador não rastreia com o app fechado ou a tela apagada: por isso o aviso na tela.
 */
export function LocationTracker({ tripId }: { tripId: string }) {
  const [status, setStatus] = useState<Status>("starting");
  const lastSent = useRef(0);

  useEffect(() => {
    if (!("geolocation" in navigator)) {
      const timer = setTimeout(() => setStatus("unsupported"), 0);
      return () => clearTimeout(timer);
    }
    let wakeLock: WakeLockSentinel | null = null;
    const keepAwake = async () => {
      try {
        if ("wakeLock" in navigator && document.visibilityState === "visible") wakeLock = await navigator.wakeLock.request("screen");
      } catch {
        // sem suporte ou bateria fraca: segue sem manter a tela acesa
      }
    };
    void keepAwake();
    const onVisible = () => {
      if (document.visibilityState === "visible") void keepAwake();
    };
    document.addEventListener("visibilitychange", onVisible);

    const watch = navigator.geolocation.watchPosition(
      (p) => {
        setStatus("on");
        const now = Date.now();
        if (now - lastSent.current < SEND_EVERY_MS) return;
        lastSent.current = now;
        void sendPosition(tripId, { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
      },
      (error) => setStatus(error.code === error.PERMISSION_DENIED ? "denied" : "starting"),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watch);
      document.removeEventListener("visibilitychange", onVisible);
      void wakeLock?.release();
    };
  }, [tripId]);

  if (status === "on") {
    return (
      <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
        <MapPin className="h-3.5 w-3.5" /> Localização ativa. Deixe o app aberto durante a rota.
      </p>
    );
  }
  if (status === "denied" || status === "unsupported") {
    return (
      <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
        <MapPinOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {status === "denied"
          ? "A localização está bloqueada. Libere a localização deste site nas configurações do navegador para a logística acompanhar a rota."
          : "Este celular não consegue enviar a localização."}
      </p>
    );
  }
  return <p className="mt-3 rounded-xl bg-neutral-100 px-3 py-2 text-xs text-neutral-500">Procurando o sinal de GPS…</p>;
}
