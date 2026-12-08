"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** De quanto em quanto tempo a tela busca os dados de novo, mesmo que o canal ao vivo não avise. */
const POLL_SECONDS = 10;

/**
 * Mantém a tela em dia sem precisar recarregar: atualiza na hora quando alguém muda uma viagem ou uma parada
 * (Supabase Realtime) e, por garantia, busca de novo a cada poucos segundos enquanto a aba está à vista e
 * quando a pessoa volta para ela. Assim o check-in do motorista aparece mesmo que o canal ao vivo falhe.
 */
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

    const poll = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, POLL_SECONDS * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [router, positions]);

  return null;
}
