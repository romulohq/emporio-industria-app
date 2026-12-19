"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDaysISO, fortalezaDateISO } from "@/lib/dates";
import { cycleIsDue, incidentKind, isWeekday, pendingQuantity, resolutionsFor } from "@/lib/compras/cycle";
import { daysLate } from "@/lib/compras/purchases";
import { loadOpenIncidents } from "@/lib/compras/incidents";
import { PURCHASE_DAY_KEY, readPurchaseDay } from "@/lib/compras/purchase-day";
import type { PurchaseIncidentResolution } from "@/lib/types/database.types";

export type PurchaseResult = { error?: string; saved?: number; items?: number; suppliers?: number };

const patchSchema = z
  .object({
    hidden: z.boolean(),
    flagged: z.boolean(),
    supplier_id: z.string().uuid().nullable(),
    quantity: z.number().min(0).max(100_000_000).nullable(),
    unit: z.string().trim().max(12).nullable(),
    lead_days: z.number().int().min(1).max(30),
    ordered: z.boolean(),
  })
  .partial();

const saveSchema = z.object({
  material_ids: z.array(z.string().uuid()).min(1).max(400),
  patch: patchSchema,
  /** quantidade sugerida por item: só vale para quem ainda não tem quantidade (ao marcar "pedido feito") */
  quantities: z.record(z.string().uuid(), z.number().min(0).max(100_000_000)).optional(),
});

/** Salva o que mudou em um ou mais itens do Relatório de compras (oculto, marcado, fornecedor, quantidade, pedido feito). */
export async function saveDraftItems(input: unknown): Promise<PurchaseResult> {
  await requireComprasAccess("compras-materias");
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  const { material_ids: ids, patch, quantities = {} } = parsed.data;
  const supabase = await createClient();

  const { data: current, error: readError } = await supabase.from("purchase_draft_items").select("material_id, supplier_id, quantity").in("material_id", ids);
  if (readError) return { error: "Não foi possível salvar." };
  const currentQuantity = new Map((current ?? []).map((r) => [r.material_id as string, r.quantity === null ? null : Number(r.quantity)]));
  const currentSupplier = new Map((current ?? []).map((r) => [r.material_id as string, (r.supplier_id as string | null) ?? null]));

  const changes: Record<string, unknown> = { ...patch, updated_at: new Date().toISOString() };
  // trocar o fornecedor desfaz o "pedido feito": o pedido era para o outro fornecedor
  if (patch.supplier_id !== undefined && patch.ordered === undefined) {
    changes.ordered = false;
    changes.ordered_at = null;
  }
  // o fornecedor escolhido traz o prazo de entrega padrão dele (a menos que o prazo tenha sido enviado junto)
  if (patch.supplier_id && patch.lead_days === undefined) {
    const { data: supplier } = await supabase.from("suppliers").select("default_lead_days").eq("id", patch.supplier_id).maybeSingle();
    if (supplier?.default_lead_days) changes.lead_days = supplier.default_lead_days;
  }
  if (patch.ordered === true) {
    const missing = ids.filter((id) => (patch.supplier_id !== undefined ? patch.supplier_id : (currentSupplier.get(id) ?? null)) === null);
    if (missing.length > 0) return { error: "Relacione o item com um fornecedor antes de marcar que o pedido foi feito." };
    changes.ordered_at = new Date().toISOString();
  }
  if (patch.ordered === false) changes.ordered_at = null;

  const { data, error } = await supabase
    .from("purchase_draft_items")
    .upsert(
      ids.map((material_id) => {
        const suggested = quantities[material_id];
        const fill = suggested !== undefined && patch.quantity === undefined && (currentQuantity.get(material_id) ?? null) === null;
        return { material_id, ...changes, ...(fill ? { quantity: suggested } : {}) };
      }),
      { onConflict: "material_id" }
    )
    .select("material_id");
  // sem permissão no Compras o banco não dá erro: simplesmente não grava nenhuma linha
  if (error || !data || data.length === 0) return { error: "Não foi possível salvar. Verifique se você tem acesso ao menu Compras." };
  return { saved: data.length };
}

/** Finaliza as compras: o que já foi pedido (com fornecedor) vira uma compra e vai para o Recebimento em tempo real. */
export async function finalizePurchases(): Promise<PurchaseResult> {
  const { userId } = await requireComprasAccess("compras-materias");
  const supabase = await createClient();

  // as incidências do ciclo anterior precisam de devolutiva antes de finalizar
  const { data: cycle } = await supabase.from("purchase_cycles").select("started_at, legacy").order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (cycle && !cycle.legacy) {
    const open = await loadOpenIncidents(supabase, cycle.started_at as string, fortalezaDateISO());
    if (open.length > 0) return { error: `Registre a devolutiva das ${open.length} incidência(s) do ciclo anterior antes de finalizar as compras.` };
  }

  const { data: drafts, error } = await supabase
    .from("purchase_draft_items")
    .select("material_id, supplier_id, quantity, unit, lead_days")
    .eq("ordered", true)
    .eq("hidden", false)
    .not("supplier_id", "is", null);
  if (error) return { error: "Não foi possível ler os pedidos." };
  if (!drafts || drafts.length === 0) return { error: "Nenhum item foi marcado como pedido feito ainda." };

  // um item que ainda está aguardando de uma compra anterior não entra de novo (evita o mesmo item repetido no Recebimento)
  const { data: waiting } = await supabase
    .from("purchase_items")
    .select("material_id")
    .eq("status", "aguardando")
    .in("material_id", drafts.map((d) => d.material_id as string));
  const alreadyWaiting = new Set((waiting ?? []).map((w) => w.material_id as string));
  const fresh = drafts.filter((d) => !alreadyWaiting.has(d.material_id as string));
  if (fresh.length === 0) return { error: "Esses itens já estão aguardando no Recebimento em tempo real: não foi criada uma compra repetida." };

  const materialIds = drafts.map((d) => d.material_id as string);
  const supplierIds = [...new Set(fresh.map((d) => d.supplier_id as string))];
  const [{ data: materials }, { data: suppliers }] = await Promise.all([
    supabase.from("stock_materials").select("id, name, unit, position").in("id", materialIds),
    supabase.from("suppliers").select("id, name").in("id", supplierIds),
  ]);
  const material = new Map((materials ?? []).map((m) => [m.id as string, m]));
  const supplierName = new Map((suppliers ?? []).map((s) => [s.id as string, s.name as string]));

  const purchaseDate = fortalezaDateISO();
  const { data: batch, error: batchError } = await supabase
    .from("purchase_batches")
    .insert({ purchase_date: purchaseDate, finalized_by: userId })
    .select("id")
    .single();
  if (batchError || !batch) return { error: "Não foi possível criar a compra." };

  // agrupados por fornecedor (alfabético) e, dentro de cada um, na ordem da lista de matérias-primas
  const rows = fresh
    .map((d) => ({ d, m: material.get(d.material_id as string), supplier: supplierName.get(d.supplier_id as string) ?? "Fornecedor" }))
    .filter((r) => r.m)
    .sort((a, b) => a.supplier.localeCompare(b.supplier, "pt-BR") || Number(a.m!.position) - Number(b.m!.position))
    .map((r, i) => ({
      batch_id: batch.id as string,
      material_id: r.d.material_id as string,
      name: String(r.m!.name).replace(/^MP\s+/i, ""),
      supplier_id: r.d.supplier_id as string,
      supplier_name: r.supplier,
      quantity: r.d.quantity === null ? null : Number(r.d.quantity),
      unit: (r.d.unit as string | null) ?? (r.m!.unit as string),
      position: i,
      // o dia do pedido conta como dia 1: pedido na segunda com prazo de 3 dias vale até quarta, 23:59
      // (só aparece em atraso a partir de quinta)
      expected_date: addDaysISO(purchaseDate, Number(r.d.lead_days ?? 3) - 1),
    }));
  const { error: itemsError } = await supabase.from("purchase_items").insert(rows);
  if (itemsError) {
    await supabase.from("purchase_batches").delete().eq("id", batch.id as string);
    return { error: "Não foi possível enviar os itens para o recebimento." };
  }

  // a lista de trabalho recomeça: o fornecedor continua relacionado, mas o pedido, a quantidade e a previsão saem
  await supabase
    .from("purchase_draft_items")
    .update({ ordered: false, ordered_at: null, quantity: null, expected_date: null, flagged: false, updated_at: new Date().toISOString() })
    .in("material_id", materialIds);

  revalidatePath("/compras/materias-primas/relatorio");
  revalidatePath("/compras/materias-primas/recebimento");
  return { items: rows.length, suppliers: supplierIds.length };
}

// ---------------------------------------------------------------------------------------------------------------
// Ciclo de compras

/** Só administradores escolhem o dia da compra. */
export async function setPurchaseDay(day: string | null): Promise<PurchaseResult> {
  const { profile } = await requireComprasAccess("compras-materias");
  if (!profile.is_admin) return { error: "Só administradores podem mudar o dia da compra." };
  const admin = createAdminClient();
  if (day === null || day === "") {
    const { error } = await admin.from("app_settings").delete().eq("key", PURCHASE_DAY_KEY);
    if (error) return { error: "Não foi possível salvar." };
  } else {
    if (!isWeekday(day)) return { error: "Dia inválido." };
    const { error } = await admin.from("app_settings").upsert({ key: PURCHASE_DAY_KEY, value: day, updated_at: new Date().toISOString() });
    if (error) return { error: "Não foi possível salvar." };
  }
  revalidatePath("/compras/materias-primas/relatorio");
  return {};
}

/** A última contagem de cada item (a mais recente), em ordem de data decrescente. */
async function latestCounts(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await supabase.from("stock_material_counts").select("material_id, quantity, count_date").order("count_date", { ascending: false }).limit(4000);
  const last = new Map<string, { quantity: number; count_date: string }>();
  for (const c of data ?? []) {
    const id = c.material_id as string;
    if (!last.has(id)) last.set(id, { quantity: Number(c.quantity), count_date: c.count_date as string });
  }
  return last;
}

async function writeStockSnapshot(supabase: Awaited<ReturnType<typeof createClient>>, cycleId: string): Promise<boolean> {
  const [last, { data: materials }] = await Promise.all([latestCounts(supabase), supabase.from("stock_materials").select("id").eq("active", true)]);
  const rows = (materials ?? [])
    .map((m) => ({ id: m.id as string, c: last.get(m.id as string) }))
    .filter((r) => r.c)
    .map((r) => ({ cycle_id: cycleId, material_id: r.id, quantity: r.c!.quantity, count_date: r.c!.count_date }));
  await supabase.from("purchase_cycle_stock").delete().eq("cycle_id", cycleId);
  if (rows.length === 0) return true;
  const { error } = await supabase.from("purchase_cycle_stock").insert(rows);
  return !error;
}

/**
 * "Iniciar compras": abre o ciclo novo, congela o último estoque contado e zera a lista de trabalho (os fornecedores ficam).
 * Sem `manual`, só vale quando chegou o dia da compra; com `manual` (botão "Iniciar nova compra") vale a qualquer dia.
 */
export async function startPurchaseCycle(manual = false): Promise<PurchaseResult> {
  const { userId } = await requireComprasAccess("compras-materias");
  const supabase = await createClient();
  const today = fortalezaDateISO();

  const [weekday, { data: latest }] = await Promise.all([
    readPurchaseDay(),
    supabase.from("purchase_cycles").select("cycle_date, started_at").order("started_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  // clique duplo: um ciclo iniciado há instantes não é iniciado de novo
  if (latest && Date.now() - Date.parse(latest.started_at as string) < 30_000) return { error: "A compra acabou de ser iniciada." };
  if (manual !== true && !cycleIsDue(((latest?.cycle_date as string | undefined) ?? null), today, weekday)) return { error: "A compra desta semana já foi iniciada." };

  // pedido feito e ainda não finalizado não pode ser jogado fora
  const { data: ordered } = await supabase.from("purchase_draft_items").select("material_id").eq("ordered", true).eq("hidden", false).not("supplier_id", "is", null);
  if (ordered && ordered.length > 0) {
    return { error: `Há ${ordered.length} item(ns) com pedido feito que ainda não foram finalizados. Finalize as compras antes de iniciar a nova.` };
  }

  const { data: cycle, error } = await supabase.from("purchase_cycles").insert({ cycle_date: today, started_by: userId }).select("id").single();
  if (error || !cycle) return { error: "Não foi possível iniciar as compras." };
  if (!(await writeStockSnapshot(supabase, cycle.id as string))) {
    await supabase.from("purchase_cycles").delete().eq("id", cycle.id as string);
    return { error: "Não foi possível guardar o estoque. Tente de novo." };
  }

  // a lista de trabalho recomeça: o fornecedor, o prazo e o que está oculto continuam
  await supabase
    .from("purchase_draft_items")
    .update({ ordered: false, ordered_at: null, quantity: null, expected_date: null, flagged: false, updated_at: new Date().toISOString() })
    .not("material_id", "is", null);

  revalidatePath("/compras/materias-primas/relatorio");
  return {};
}

/** "Atualizar estoque": troca o estoque congelado pela última contagem de cada item. */
export async function refreshCycleStock(): Promise<PurchaseResult> {
  await requireComprasAccess("compras-materias");
  const supabase = await createClient();
  const { data: cycle } = await supabase.from("purchase_cycles").select("id").order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (!cycle) return { error: "Não há compra em andamento." };
  if (!(await writeStockSnapshot(supabase, cycle.id as string))) return { error: "Não foi possível atualizar o estoque." };
  await supabase.from("purchase_cycles").update({ stock_refreshed_at: new Date().toISOString() }).eq("id", cycle.id as string);
  revalidatePath("/compras/materias-primas/relatorio");
  return {};
}

const resolveSchema = z.object({
  item_id: z.string().uuid(),
  resolution: z.enum(["recomprar", "trocar_fornecedor", "ainda_chega", "ja_chegou", "cancelar"]),
  new_expected_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  note: z.string().trim().max(300).nullable().optional(),
});

/** Registra a devolutiva de uma incidência e aplica o que ela pede (recomprar, nova previsão, marcar recebido...). */
export async function resolveIncident(input: unknown): Promise<PurchaseResult> {
  const { userId } = await requireComprasAccess("compras-materias");
  const parsed = resolveSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  const { item_id, resolution, new_expected_date, note } = parsed.data;
  const supabase = await createClient();
  const today = fortalezaDateISO();

  const [{ data: cycle }, { data: item }] = await Promise.all([
    supabase.from("purchase_cycles").select("id, started_at, legacy").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("purchase_items").select("*").eq("id", item_id).maybeSingle(),
  ]);
  if (!cycle || cycle.legacy || !item) return { error: "Incidência não encontrada." };
  const { data: batch } = await supabase.from("purchase_batches").select("purchase_date, finalized_at").eq("id", item.batch_id).maybeSingle();
  if (!batch || (batch.finalized_at as string) >= (cycle.started_at as string)) return { error: "Este item não é do ciclo anterior." };

  const quantity = item.quantity === null ? null : Number(item.quantity);
  const receivedQuantity = item.received_quantity === null ? null : Number(item.received_quantity);
  const source = { status: item.status, expectedDate: item.expected_date as string | null, purchaseDate: batch.purchase_date as string, quantity, receivedQuantity };
  const kind = incidentKind(source, today);
  if (!kind) return { error: "Este item não tem mais incidência: atualize a tela." };
  if (!resolutionsFor(kind).includes(resolution as PurchaseIncidentResolution)) return { error: "Essa devolutiva não vale para este tipo de incidência." };
  if (resolution === "ainda_chega" && (!new_expected_date || new_expected_date < today)) return { error: "Informe a nova previsão de entrega (de hoje em diante)." };
  if ((resolution === "recomprar" || resolution === "trocar_fornecedor") && !item.material_id) return { error: "Este item não está mais na lista de matérias-primas." };

  // o registro entra primeiro: o índice único impede duas devolutivas ao mesmo tempo
  const { data: incident, error: insertError } = await supabase
    .from("purchase_incidents")
    .insert({
      cycle_id: cycle.id as string,
      item_id,
      material_id: item.material_id,
      name: item.name,
      supplier_id: item.supplier_id,
      supplier_name: item.supplier_name,
      kind,
      ordered_quantity: quantity,
      received_quantity: receivedQuantity,
      unit: item.unit,
      expected_date: item.expected_date,
      days_late: kind === "nao_entregue" ? daysLate(source, today) : null,
      resolution,
      new_expected_date: resolution === "ainda_chega" ? (new_expected_date ?? null) : null,
      note: note ? note : null,
      resolved_by: userId,
    })
    .select("id")
    .single();
  if (insertError || !incident) return { error: insertError?.code === "23505" ? "Esta incidência já recebeu devolutiva." : "Não foi possível registrar a devolutiva." };

  const now = new Date().toISOString();
  let failed = false;
  if (resolution === "ainda_chega") {
    const { data } = await supabase
      .from("purchase_items")
      .update({ status: "aguardando", expected_date: new_expected_date, received_at: null, received_by: null, received_quantity: null, updated_at: now })
      .eq("id", item_id)
      .select("id");
    failed = !data || data.length === 0;
  } else if (resolution === "ja_chegou") {
    const { data } = await supabase
      .from("purchase_items")
      .update({ status: "recebido", received_at: now, received_by: userId, received_quantity: null, updated_at: now })
      .eq("id", item_id)
      .select("id");
    failed = !data || data.length === 0;
  } else {
    if (resolution === "recomprar" || resolution === "trocar_fornecedor") {
      const { data } = await supabase
        .from("purchase_draft_items")
        .upsert(
          {
            material_id: item.material_id as string,
            hidden: false,
            ordered: false,
            ordered_at: null,
            expected_date: null,
            supplier_id: resolution === "recomprar" ? (item.supplier_id as string | null) : null,
            quantity: pendingQuantity(kind, quantity, receivedQuantity),
            unit: item.unit as string | null,
            updated_at: now,
          },
          { onConflict: "material_id" }
        )
        .select("material_id");
      failed = !data || data.length === 0;
    }
    // o que não chegou deixa de ficar "aguardando" no Recebimento (a devolutiva já diz o que foi feito)
    if (!failed && kind === "nao_entregue") {
      const { data } = await supabase
        .from("purchase_items")
        .update({ status: "faltou", received_at: now, received_by: userId, received_quantity: null, updated_at: now })
        .eq("id", item_id)
        .select("id");
      failed = !data || data.length === 0;
    }
  }
  if (failed) {
    await supabase.from("purchase_incidents").delete().eq("id", incident.id as string);
    return { error: "Não foi possível aplicar a devolutiva. Verifique se você tem acesso ao menu Compras." };
  }

  revalidatePath("/compras/materias-primas/relatorio");
  revalidatePath("/compras/materias-primas/recebimento");
  return { saved: 1 };
}
