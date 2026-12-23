"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const POLL_SECONDS = 10;

/** Mantém o Recebimento em dia: atualiza na hora quando alguém muda um item (Supabase Realtime) e, por garantia, a cada poucos segundos. */
export function ReceivingLive({ table = "purchase_items" }: { table?: "purchase_items" | "hortifruti_order_items" }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 400);
    };
    const channel = supabase
      .channel(`recebimento-ao-vivo-${table}`)
      .on("postgres_changes", { event: "*", schema: "public", table }, refresh)
      .subscribe();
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
      supabase.removeChannel(channel);
    };
  }, [router, table]);
  return null;
}
