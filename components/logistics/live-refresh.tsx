"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** Atualiza a tela quando alguém muda uma viagem ou uma parada (Supabase Realtime), sem precisar recarregar. */
export function LiveRefresh({ positions = false }: { positions?: boolean }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    // várias mudanças seguidas (ex.: concluir uma parada e chegar na outra) viram uma só atualização
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 400);
    };
    let channel = supabase
      .channel("logistica-ao-vivo")
      .on("postgres_changes", { event: "*", schema: "public", table: "logistics_stops" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "logistics_trips" }, refresh);
    // o Monitor também acompanha a localização que o celular do motorista manda
    if (positions) channel = channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "logistics_trip_positions" }, refresh);
    channel.subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [router, positions]);

  return null;
}
