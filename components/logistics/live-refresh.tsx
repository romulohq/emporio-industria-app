"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** Atualiza a tela quando alguém muda uma viagem ou uma parada (Supabase Realtime), sem precisar recarregar. */
export function LiveRefresh() {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    // várias mudanças seguidas (ex.: concluir uma parada e chegar na outra) viram uma só atualização
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 400);
    };
    const channel = supabase
      .channel("logistica-ao-vivo")
      .on("postgres_changes", { event: "*", schema: "public", table: "logistics_stops" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "logistics_trips" }, refresh)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [router]);

  return null;
}
