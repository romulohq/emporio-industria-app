"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import type { StockHighlight } from "@/lib/types/database.types";

/** Highlighter colours offered on the count screen. */
export const HIGHLIGHT_COLORS = [
  { value: "#fde047", label: "Amarelo" },
  { value: "#86efac", label: "Verde" },
  { value: "#f9a8d4", label: "Rosa" },
  { value: "#93c5fd", label: "Azul" },
  { value: "#fdba74", label: "Laranja" },
  { value: "#c4b5fd", label: "Roxo" },
  { value: "#fca5a5", label: "Vermelho" },
] as const;

/**
 * A marca de um produto guarda a cor do marca-texto e/o sublinhado num único texto (a coluna `color`):
 * "#fde047" (só cor), "u" (só sublinhado) ou "#fde047|u" (os dois).
 */
export type ParsedMark = { color: string | null; underline: boolean };

export function parseMark(value: string | undefined): ParsedMark {
  if (!value) return { color: null, underline: false };
  const parts = value.split("|");
  return { color: parts.find((p) => p.startsWith("#")) ?? null, underline: parts.includes("u") };
}

export function composeMark(mark: ParsedMark): string | null {
  const parts = [mark.color, mark.underline ? "u" : null].filter(Boolean);
  return parts.length > 0 ? parts.join("|") : null;
}

type Marks = Record<string, string>;
const EMPTY: Marks = {};

// As marcas são compartilhadas: ficam na tabela stock_highlights (uma linha por produto e por dia de
// contagem), quem abre a tela as lê e as mudanças dos outros chegam ao vivo pelo Supabase Realtime.
// Aqui fica uma cópia por dia, para a tela reagir na hora (a marca aparece antes de a gravação voltar).
const byDate = new Map<string, Marks>();
const listeners = new Set<() => void>();

function publish(date: string, marks: Marks) {
  byDate.set(date, marks);
  listeners.forEach((listener) => listener());
}

const marksOf = (date: string): Marks => byDate.get(date) ?? EMPTY;

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

async function reload(date: string) {
  const { data } = await createClient().from("stock_highlights").select("product_id, color").eq("count_date", date);
  if (!data) return;
  publish(date, Object.fromEntries((data as Pick<StockHighlight, "product_id" | "color">[]).map((r) => [r.product_id, r.color])));
}

// Versão antiga: as marcas ficavam só no navegador de quem marcou ("data:produto" -> cor). Na primeira vez que o
// dia é aberto, o que existir aqui sobe para o compartilhado, para ninguém perder o que já tinha marcado.
const LEGACY_KEY = "stock-highlights-v2";
async function adoptLegacyMarks(date: string) {
  try {
    const raw = window.localStorage.getItem(LEGACY_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    if (!parsed || typeof parsed !== "object") return;
    const prefix = `${date}:`;
    const mine = Object.entries(parsed).filter(([key, value]) => key.startsWith(prefix) && typeof value === "string");
    if (mine.length === 0) return;

    const shared = marksOf(date);
    const rows = mine
      .map(([key, color]) => ({ count_date: date, product_id: key.slice(prefix.length), color: color as string }))
      .filter((row) => !(row.product_id in shared));
    if (rows.length > 0) {
      const { error } = await createClient().from("stock_highlights").upsert(rows, { onConflict: "count_date,product_id", ignoreDuplicates: true });
      if (error) return; // não apaga o que está guardado se não conseguiu subir
      publish(date, { ...marksOf(date), ...Object.fromEntries(rows.map((r) => [r.product_id, r.color])) });
    }
    const rest = Object.fromEntries(Object.entries(parsed).filter(([key]) => !key.startsWith(prefix)));
    window.localStorage.setItem(LEGACY_KEY, JSON.stringify(rest));
  } catch {
    // armazenamento bloqueado ou corrompido: segue sem as marcas antigas
  }
}

/** Marks a product, on one count date, with a colour (null removes the mark). Everyone sees it. */
export function setHighlight(date: string, productId: string, color: string | null) {
  const next = { ...marksOf(date) };
  if (color === null) delete next[productId];
  else next[productId] = color;
  publish(date, next);

  const supabase = createClient();
  const write =
    color === null
      ? supabase.from("stock_highlights").delete().eq("count_date", date).eq("product_id", productId)
      : supabase.from("stock_highlights").upsert({ count_date: date, product_id: productId, color }, { onConflict: "count_date,product_id" });
  void Promise.resolve(write).then(({ error }) => {
    if (error) void reload(date); // não gravou: volta para o que está salvo
  });
}

/** Removes every mark of one count date, for everyone. */
export function clearHighlights(date: string) {
  publish(date, EMPTY);
  void Promise.resolve(createClient().from("stock_highlights").delete().eq("count_date", date)).then(({ error }) => {
    if (error) void reload(date);
  });
}

/** The marks of one count date: product id -> colour. Loads them, and follows the ones other people make. */
export function useHighlights(date: string): Marks {
  const marks = useSyncExternalStore(subscribe, () => marksOf(date), () => EMPTY);

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    const channel = supabase
      .channel(`stock-highlights:${date}`)
      .on<StockHighlight>(
        "postgres_changes",
        { event: "*", schema: "public", table: "stock_highlights", filter: `count_date=eq.${date}` },
        (payload) => {
          if (payload.eventType === "DELETE") {
            const old = payload.old as Partial<StockHighlight>;
            if (!old.product_id) return;
            const next = { ...marksOf(date) };
            delete next[old.product_id];
            publish(date, next);
          } else {
            publish(date, { ...marksOf(date), [payload.new.product_id]: payload.new.color });
          }
        }
      )
      .subscribe((status) => {
        // se a conexão caiu e voltou, lê de novo para não ficar com marca velha
        if (status === "SUBSCRIBED" && active) void reload(date);
      });

    void reload(date).then(() => {
      if (active) void adoptLegacyMarks(date);
    });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [date]);

  return marks;
}
