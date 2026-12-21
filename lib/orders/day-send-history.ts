import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { classifyCycleReports, type CycleReportLike } from "@/lib/orders/classify-send";
import { sendDeadlineForDelivery } from "@/lib/delivery-schedule";
import { loadOsorioScope, ruleForStore } from "@/lib/orders/osorio-scope";
import { weekdayOfISODate } from "@/lib/dates";
import type { StoreDeliveryDay } from "@/lib/types/database.types";

export type DaySendStore = {
  storeId: string;
  storeName: string;
  /** enviou no prazo, enviou depois do prazo (aceito), enviou depois do prazo e ainda espera decisão */
  state: "on_time" | "late_accepted" | "late_waiting";
  sentAt: string;
};
export type DayMissingStore = {
  storeId: string;
  storeName: string;
  /** quando foi enviado o último pedido em que a produção se baseou (null: a loja nunca tinha enviado) */
  usingOrderFrom: string | null;
};
export type DaySendHistory = { sent: DaySendStore[]; missing: DayMissingStore[] };

type SubmissionRow = { store_id: string; delivery_date: string; sent_at: string; late: boolean; acknowledged: boolean; refused: boolean };
type LastRow = { store_id: string; delivery_date: string; sent_at: string | null };

/**
 * Para cada dia de entrega do histórico: as lojas que enviaram o relato (no prazo ou depois dele) e as que não enviaram
 * (com a data do último pedido, que foi o que a produção usou), no mesmo espírito do Monitor.
 * Lojas esperadas = as que têm esse dia da semana nos dias de entrega, mais as que têm envio ou pedido para o dia.
 */
export async function loadDaySendHistory(
  supabase: SupabaseClient,
  dates: string[],
  scopeStoreIds: Set<string>,
  storeNamesById: Record<string, string>,
  contributedStoreIdsByDate: Map<string, Set<string>>
): Promise<Map<string, DaySendHistory>> {
  const result = new Map<string, DaySendHistory>();
  const storeIds = [...scopeStoreIds];
  if (dates.length === 0 || storeIds.length === 0) return result;

  const osorio = await loadOsorioScope(supabase);
  const [{ data: configs }, { data: submissions }] = await Promise.all([
    supabase.from("store_delivery_days").select("store_id, weekday").in("store_id", storeIds),
    supabase.rpc("day_send_history", { p_store_ids: storeIds, p_dates: dates }),
  ]);

  const weekdaysByStore = new Map<string, Set<string>>();
  for (const c of (configs ?? []) as Pick<StoreDeliveryDay, "store_id" | "weekday">[]) {
    const set = weekdaysByStore.get(c.store_id) ?? new Set<string>();
    set.add(c.weekday);
    weekdaysByStore.set(c.store_id, set);
  }

  // um "relatório" por envio, para o mesmo classificador do Monitor
  const rowsByKey = new Map<string, { report: CycleReportLike; refused: boolean }[]>();
  for (const s of (submissions ?? []) as SubmissionRow[]) {
    const key = `${s.store_id}:${s.delivery_date}`;
    const list = rowsByKey.get(key) ?? [];
    list.push({
      report: {
        id: `${key}:${s.sent_at}`,
        created_at: s.sent_at,
        late_for_order_id: s.late ? "late" : null,
        late_acknowledged: s.acknowledged,
      },
      refused: s.refused,
    });
    rowsByKey.set(key, list);
  }

  const missingPairs: { storeId: string; date: string }[] = [];
  for (const date of dates) {
    const weekday = weekdayOfISODate(date);
    const expected = new Set<string>();
    for (const [storeId, days] of weekdaysByStore) if (days.has(weekday)) expected.add(storeId);
    for (const id of contributedStoreIdsByDate.get(date) ?? []) if (scopeStoreIds.has(id)) expected.add(id);
    for (const key of rowsByKey.keys()) {
      const [storeId, d] = key.split(":");
      if (d === date && scopeStoreIds.has(storeId)) expected.add(storeId);
    }

    const sent: DaySendStore[] = [];
    const missing: DayMissingStore[] = [];
    for (const storeId of expected) {
      // cada fábrica tem o seu calendário (o Osório fecha no fim de semana)
      const deadlineMs = sendDeadlineForDelivery(date, ruleForStore(osorio, storeId)).getTime();
      const entries = rowsByKey.get(`${storeId}:${date}`) ?? [];
      const decisions = new Map(entries.filter((e) => e.refused).map((e) => [e.report.id, "kept"]));
      const classified = classifyCycleReports(entries.map((e) => e.report), deadlineMs, decisions);
      const name = storeNamesById[storeId] ?? "?";
      if (!classified || classified.state === "refused") {
        missing.push({ storeId, storeName: name, usingOrderFrom: null });
        missingPairs.push({ storeId, date });
      } else {
        const sentAt = new Date(classified.sentAt).toISOString();
        sent.push({
          storeId,
          storeName: name,
          sentAt,
          state: classified.state === "late" ? "late_waiting" : classified.sentAt > deadlineMs ? "late_accepted" : "on_time",
        });
      }
    }
    sent.sort((a, b) => a.storeName.localeCompare(b.storeName, "pt-BR"));
    missing.sort((a, b) => a.storeName.localeCompare(b.storeName, "pt-BR"));
    result.set(date, { sent, missing });
  }

  if (missingPairs.length > 0) {
    const { data: lasts } = await supabase.rpc("last_report_before", {
      p_store_ids: missingPairs.map((p) => p.storeId),
      p_dates: missingPairs.map((p) => p.date),
    });
    const lastByKey = new Map(((lasts ?? []) as LastRow[]).map((l) => [`${l.store_id}:${l.delivery_date}`, l.sent_at]));
    for (const [date, day] of result) {
      for (const m of day.missing) m.usingOrderFrom = lastByKey.get(`${m.storeId}:${date}`) ?? null;
    }
  }

  return result;
}
