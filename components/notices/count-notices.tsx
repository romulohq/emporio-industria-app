"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Carrot, Snowflake, Wheat, X, type LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { COUNT_KINDS, noticeWhen, pendingNotices, type CountKind, type CountNotice } from "@/lib/notices/count-notices";

const POLL_SECONDS = 30;
const VISIBLE = 3;

/** Cada tipo de contagem tem a sua cor, para saber de longe o que foi lançado. */
const STYLE: Record<CountKind, { bar: string; icon: string; label: string; Icon: LucideIcon }> = {
  hortifrut: { bar: "bg-emerald-500", icon: "bg-emerald-50 text-emerald-600 ring-emerald-100", label: "text-emerald-700", Icon: Carrot },
  materias: { bar: "bg-orange-500", icon: "bg-orange-50 text-orange-600 ring-orange-100", label: "text-orange-700", Icon: Wheat },
  congelados: { bar: "bg-sky-500", icon: "bg-sky-50 text-sky-600 ring-sky-100", label: "text-sky-700", Icon: Snowflake },
};

/** Avisos de contagem lançada: aparecem para quem tem o módulo da contagem e só saem quando a pessoa fecha. */
export function CountNotices({ userId, kinds }: { userId: string; kinds: CountKind[] }) {
  // texto, e não a lista: a tela se atualiza sozinha e a lista chega "nova" a cada vez
  const wanted = kinds.join(",");
  const [notices, setNotices] = useState<CountNotice[]>([]);
  // o que acabou de ser fechado não volta enquanto a gravação ainda está indo
  const closed = useRef(new Set<string>());

  const load = useCallback(async () => {
    if (!wanted) return setNotices([]);
    const supabase = createClient();
    const { data } = await supabase.from("count_notices").select("*").in("kind", wanted.split(",") as CountKind[]).order("updated_at", { ascending: false }).limit(50);
    const list = (data ?? []) as CountNotice[];
    if (list.length === 0) return setNotices([]);
    const { data: dismissed, error } = await supabase
      .from("count_notice_dismissals")
      .select("notice_id")
      .eq("user_id", userId)
      .in("notice_id", list.map((n) => n.id));
    if (error) return;
    setNotices(pendingNotices(list, new Set([...closed.current, ...(dismissed ?? []).map((d) => d.notice_id as string)])));
  }, [userId, wanted]);

  useEffect(() => {
    if (!wanted) return;
    const supabase = createClient();
    const first = setTimeout(load, 0);
    const channel = supabase.channel("avisos-de-contagem").on("postgres_changes", { event: "*", schema: "public", table: "count_notices" }, load).subscribe();
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_SECONDS * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [load, wanted]);

  async function dismiss(ids: string[]) {
    for (const id of ids) closed.current.add(id);
    setNotices((current) => current.filter((n) => !ids.includes(n.id)));
    await createClient()
      .from("count_notice_dismissals")
      .upsert(ids.map((notice_id) => ({ notice_id, user_id: userId })), { onConflict: "notice_id,user_id", ignoreDuplicates: true });
  }

  return <NoticeStack notices={notices} onDismiss={dismiss} />;
}

export function NoticeStack({ notices, onDismiss }: { notices: CountNotice[]; onDismiss: (ids: string[]) => void }) {
  if (notices.length === 0) return null;
  const hidden = notices.length - VISIBLE;
  const now = new Date();
  return (
    <div aria-live="polite" className="fixed bottom-4 right-4 z-30 flex w-[23rem] max-w-[calc(100vw-2rem)] flex-col gap-2.5 print:hidden">
      {notices.slice(0, VISIBLE).map((n) => {
        const style = STYLE[n.kind];
        return (
          <div key={n.id} role="status" className="relative flex items-start gap-3 overflow-hidden rounded-2xl bg-white py-3.5 pl-5 pr-10 shadow-xl ring-1 ring-black/5">
            <span className={`absolute inset-y-0 left-0 w-1.5 ${style.bar}`} aria-hidden />
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-4 ${style.icon}`}>
              <style.Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className={`text-[11px] font-bold uppercase tracking-wider ${style.label}`}>{COUNT_KINDS[n.kind].label}</p>
              <p className="text-sm font-semibold leading-snug text-neutral-900">
                {n.author_name} fez {COUNT_KINDS[n.kind].what}
              </p>
              <p className="mt-0.5 text-xs text-neutral-500">
                {n.items} {n.items === 1 ? "item" : "itens"} · {noticeWhen(n, now)}
              </p>
            </div>
            <button type="button" onClick={() => onDismiss([n.id])} aria-label="Fechar aviso" title="Fechar" className="absolute right-2 top-2 rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
      {hidden > 0 && (
        <p className="flex items-center justify-between gap-3 rounded-xl bg-white px-4 py-2 text-xs text-neutral-600 shadow-lg ring-1 ring-black/5">
          <span>
            + {hidden} {hidden === 1 ? "aviso" : "avisos"}
          </span>
          <button type="button" onClick={() => onDismiss(notices.map((n) => n.id))} className="font-semibold text-neutral-800 hover:underline">
            Fechar todos
          </button>
        </p>
      )}
    </div>
  );
}
