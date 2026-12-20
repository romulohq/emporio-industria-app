"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import type { MaterialHighlight } from "@/lib/types/database.types";

// Marca-texto do Relatório de compras: mesma ideia do marcador da Contagem de estoque (cor e/ou sublinhado numa
// coluna só; ver lib/stock/highlights.ts), mas por matéria-prima. Compartilhado: o que uma pessoa marca aparece para
// as outras ao vivo (Supabase Realtime) e as marcas valem só para o dia.
type Marks = Record<string, string>;
const EMPTY: Marks = {};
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
  const { data } = await createClient().from("material_highlights").select("material_id, color").eq("count_date", date);
  if (!data) return;
  publish(date, Object.fromEntries((data as Pick<MaterialHighlight, "material_id" | "color">[]).map((r) => [r.material_id, r.color])));
}

/** Marca uma matéria-prima num dia (null tira a marca). Todos veem. */
export function setMaterialHighlight(date: string, materialId: string, color: string | null) {
  const next = { ...marksOf(date) };
  if (color === null) delete next[materialId];
  else next[materialId] = color;
  publish(date, next);

  const supabase = createClient();
  const write =
    color === null
      ? supabase.from("material_highlights").delete().eq("count_date", date).eq("material_id", materialId)
      : supabase.from("material_highlights").upsert({ count_date: date, material_id: materialId, color }, { onConflict: "count_date,material_id" });
  void Promise.resolve(write).then(({ error }) => {
    if (error) void reload(date); // não gravou: volta ao que está salvo
  });
}

/** Tira todas as marcas do dia, para todos. */
export function clearMaterialHighlights(date: string) {
  publish(date, EMPTY);
  void Promise.resolve(createClient().from("material_highlights").delete().eq("count_date", date)).then(({ error }) => {
    if (error) void reload(date);
  });
}

/** As marcas do dia (id da matéria-prima → cor) e as que as outras pessoas fazem. */
export function useMaterialHighlights(date: string): Marks {
  const marks = useSyncExternalStore(subscribe, () => marksOf(date), () => EMPTY);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    const channel = supabase
      .channel(`material-highlights:${date}`)
      .on<MaterialHighlight>("postgres_changes", { event: "*", schema: "public", table: "material_highlights", filter: `count_date=eq.${date}` }, (payload) => {
        if (payload.eventType === "DELETE") {
          const old = payload.old as Partial<MaterialHighlight>;
          if (!old.material_id) return;
          const next = { ...marksOf(date) };
          delete next[old.material_id];
          publish(date, next);
        } else {
          publish(date, { ...marksOf(date), [payload.new.material_id]: payload.new.color });
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED" && active) void reload(date);
      });
    void reload(date);
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [date]);

  return marks;
}
