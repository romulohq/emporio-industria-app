import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { COUNT_KINDS, SAME_NOTICE_HOURS, type CountKind } from "./count-notices";

/**
 * Registra (ou atualiza) o aviso "fulano fez a contagem". Para usuário logado, o número de itens é o que ele
 * já contou naquele dia; pelo link público, o que veio no envio. Uma falha aqui nunca impede a contagem.
 */
export async function recordCountNotice({
  kind,
  date,
  authorId,
  authorName,
  items,
}: {
  kind: CountKind;
  date: string;
  authorId: string | null;
  authorName: string;
  items: number;
}): Promise<void> {
  try {
    const admin = createAdminClient();
    let total = items;
    if (authorId) {
      const { count } = await admin.from(COUNT_KINDS[kind].table).select("count_date", { count: "exact", head: true }).eq("count_date", date).eq("counted_by", authorId);
      total = count || items;
    }
    if (total <= 0) return;

    const since = new Date(Date.now() - SAME_NOTICE_HOURS * 3_600_000).toISOString();
    const recent = admin.from("count_notices").select("id").eq("kind", kind).eq("count_date", date).gte("updated_at", since);
    const { data: open } = await (authorId ? recent.eq("author_id", authorId) : recent.is("author_id", null).eq("author_name", authorName))
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const changes = { author_name: authorName, items: total, updated_at: new Date().toISOString() };
    const { error } = open
      ? await admin.from("count_notices").update(changes).eq("id", open.id as string)
      : await admin.from("count_notices").insert({ kind, count_date: date, author_id: authorId, ...changes });
    if (error) console.error("aviso de contagem:", error.message);
  } catch (e) {
    console.error("aviso de contagem:", e);
  }
}
