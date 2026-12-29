"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_RECEIVING_HOURS, RECEIVING_HOURS_KEY } from "@/lib/compras/receiving-hours";
import { addDaysISO, fortalezaDateISO } from "@/lib/dates";
import { incidentKind, pendingQuantity, pendingRedo, resolutionsFor } from "@/lib/compras/cycle";
import { canEditPurchaseQuantity } from "@/lib/compras/quantity-editors";
import { daysLate } from "@/lib/compras/purchases";
import { firstName, loadCurrentOrder, loadPurchaseLock } from "@/lib/compras/order";
import type { PurchaseIncidentKind, PurchaseIncidentResolution } from "@/lib/types/database.types";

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

  // o fornecedor escolhido fica salvo na relação do item ("Fornecem este item"): nas próximas compras ele já vem na frente da lista
  if (typeof patch.supplier_id === "string") {
    await supabase
      .from("stock_material_suppliers")
      .upsert(ids.map((material_id) => ({ material_id, supplier_id: patch.supplier_id as string })), { onConflict: "material_id,supplier_id", ignoreDuplicates: true });
  }
  return { saved: data.length };
}

/** Salva os horários de recebimento da fábrica que saem na impressão do pedido, com quem atualizou por último. */
export async function saveReceivingHours(input: unknown): Promise<PurchaseResult> {
  const { profile } = await requireComprasAccess("compras-materias");
  const parsed = z.object({ text: z.string().trim().max(MAX_RECEIVING_HOURS) }).safeParse(input);
  if (!parsed.success) return { error: "Texto inválido." };
  const now = new Date().toISOString();
  const value = JSON.stringify({ text: parsed.data.text, updatedAt: now, updatedBy: firstName(profile.full_name, profile.email) });
  // app_settings só aceita administrador no banco: o acesso ao menu Compras já foi conferido acima
  const { error } = await createAdminClient().from("app_settings").upsert({ key: RECEIVING_HOURS_KEY, value, updated_at: now });
  if (error) return { error: "Não foi possível salvar os horários." };
  revalidatePath("/compras/materias-primas/relatorio");
  return {};
}

/** Finaliza as compras: o que já foi pedido (com fornecedor) vira uma compra e vai para o Recebimento em tempo real. */
export async function finalizePurchases(): Promise<PurchaseResult> {
  const { userId } = await requireComprasAccess("compras-materias");
  const supabase = await createClient();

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

  // a compra terminou: o estoque é destravado
  await supabase.from("purchase_cycles").update({ finished_at: new Date().toISOString() }).is("finished_at", null).eq("legacy", false);

  revalidatePath("/compras/materias-primas");
  revalidatePath("/compras/materias-primas/relatorio");
  revalidatePath("/compras/materias-primas/recebimento");
  return { items: rows.length, suppliers: supplierIds.length };
}

// ---------------------------------------------------------------------------------------------------------------
// Ciclo de compras

/**
 * "Pedido será refeito" decidido e ainda não comprado de novo (por exemplo, pelo Recebimento entre uma compra e outra):
 * volta para a lista de trabalho com o fornecedor e a quantidade, para não se perder quando a lista recomeça.
 */
async function restoreRedoDrafts(supabase: Awaited<ReturnType<typeof createClient>>, since: string): Promise<void> {
  const [{ data: decisions }, { data: batches }] = await Promise.all([
    supabase
      .from("purchase_incidents")
      .select("material_id, supplier_id, resolution, kind, ordered_quantity, received_quantity, unit, resolved_at")
      .in("resolution", ["recomprar", "trocar_fornecedor"])
      .not("material_id", "is", null)
      .gte("resolved_at", since),
    supabase.from("purchase_batches").select("id, finalized_at").gte("finalized_at", since),
  ]);
  if (!decisions || decisions.length === 0) return;
  const sentAt = new Map((batches ?? []).map((b) => [b.id as string, b.finalized_at as string]));
  const { data: sent } = sentAt.size > 0 ? await supabase.from("purchase_items").select("material_id, batch_id").in("batch_id", [...sentAt.keys()]) : { data: [] };
  const rows = pendingRedo(
    decisions.map((d) => ({
      materialId: d.material_id as string,
      supplierId: (d.supplier_id as string | null) ?? null,
      resolution: d.resolution as PurchaseIncidentResolution,
      kind: d.kind as PurchaseIncidentKind,
      orderedQuantity: d.ordered_quantity === null ? null : Number(d.ordered_quantity),
      receivedQuantity: d.received_quantity === null ? null : Number(d.received_quantity),
      unit: (d.unit as string | null) ?? null,
      resolvedAt: d.resolved_at as string,
    })),
    (sent ?? []).filter((i) => i.material_id).map((i) => ({ materialId: i.material_id as string, finalizedAt: sentAt.get(i.batch_id as string) as string }))
  );
  if (rows.length === 0) return;
  const now = new Date().toISOString();
  await supabase.from("purchase_draft_items").upsert(rows.map((r) => ({ ...r, hidden: false, ordered: false, updated_at: now })), { onConflict: "material_id" });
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
 * "Novo pedido de compras": trava o estoque (congela a última contagem de cada item), zera a lista de trabalho (os
 * fornecedores, prazos e itens ocultos continuam) e avisa os outros usuários de que há uma compra em andamento.
 */
export async function startPurchaseCycle(): Promise<PurchaseResult> {
  const { userId, profile } = await requireComprasAccess("compras-materias");
  const supabase = await createClient();

  const lock = await loadPurchaseLock(supabase);
  if (lock) return { error: `${lock.byName} já está em processo de compras.` };

  // pedido feito e ainda não finalizado não pode ser jogado fora
  const { data: ordered } = await supabase.from("purchase_draft_items").select("material_id").eq("ordered", true).eq("hidden", false).not("supplier_id", "is", null);
  if (ordered && ordered.length > 0) {
    return { error: `Há ${ordered.length} item(ns) com pedido feito que ainda não foram finalizados. Finalize as compras antes de iniciar um novo pedido.` };
  }

  const { data: before } = await supabase.from("purchase_cycles").select("started_at").order("started_at", { ascending: false }).limit(1).maybeSingle();

  const { data: cycle, error } = await supabase
    .from("purchase_cycles")
    .insert({ cycle_date: fortalezaDateISO(), started_by: userId, started_by_name: firstName(profile.full_name, profile.email) })
    .select("id")
    .single();
  // o índice único de "compra em andamento" barra duas iniciadas ao mesmo tempo
  if (error?.code === "23505") return { error: "Já há uma compra em andamento." };
  if (error || !cycle) return { error: "Não foi possível iniciar o pedido de compras." };
  if (!(await writeStockSnapshot(supabase, cycle.id as string))) {
    await supabase.from("purchase_cycles").delete().eq("id", cycle.id as string);
    return { error: "Não foi possível guardar o estoque. Tente de novo." };
  }

  // a lista de trabalho recomeça: o fornecedor, o prazo e o que está oculto continuam
  await supabase
    .from("purchase_draft_items")
    .update({ ordered: false, ordered_at: null, quantity: null, expected_date: null, flagged: false, updated_at: new Date().toISOString() })
    .not("material_id", "is", null);
  if (before) await restoreRedoDrafts(supabase, before.started_at as string);

  revalidatePath("/compras/materias-primas");
  revalidatePath("/compras/materias-primas/relatorio");
  return {};
}

/** Destrava o estoque sem finalizar (compra cancelada ou esquecida). */
export async function unlockPurchaseCycle(): Promise<PurchaseResult> {
  await requireComprasAccess("compras-materias");
  const supabase = await createClient();
  const { data, error } = await supabase.from("purchase_cycles").update({ finished_at: new Date().toISOString() }).is("finished_at", null).eq("legacy", false).select("id");
  if (error || !data) return { error: "Não foi possível destravar o estoque." };
  revalidatePath("/compras/materias-primas");
  revalidatePath("/compras/materias-primas/relatorio");
  return {};
}

/** "Atualizar estoque": troca o estoque travado pela última contagem de cada item (inclusive as feitas depois que a compra começou). */
export async function refreshCycleStock(): Promise<PurchaseResult> {
  await requireComprasAccess("compras-materias");
  const supabase = await createClient();
  const { data: cycle } = await supabase.from("purchase_cycles").select("id").is("finished_at", null).eq("legacy", false).order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (!cycle) return { error: "Não há compra em andamento: inicie um novo pedido de compras." };
  if (!(await writeStockSnapshot(supabase, cycle.id as string))) return { error: "Não foi possível atualizar o estoque." };
  await supabase.from("purchase_cycles").update({ stock_refreshed_at: new Date().toISOString() }).eq("id", cycle.id as string);
  revalidatePath("/compras/materias-primas/relatorio");
  return {};
}

// ---------------------------------------------------------------------------------------------------------------
// Editar pedido (depois de finalizar)

const updateItemSchema = z.object({ item_id: z.string().uuid(), quantity: z.number().min(0).max(100_000_000).nullable() });

/** Muda a quantidade de um item do pedido já finalizado. */
export async function updateOrderItem(input: unknown): Promise<PurchaseResult> {
  const { userId } = await requireComprasAccess("compras-materias");
  const parsed = updateItemSchema.safeParse(input);
  if (!parsed.success) return { error: "Dados inválidos." };
  if (!(await canEditPurchaseQuantity(userId))) return { error: "Você não tem permissão para alterar a quantidade do pedido." };
  const supabase = await createClient();
  const order = await loadCurrentOrder(supabase);
  if (!order.items.some((i) => i.id === parsed.data.item_id)) return { error: "Este item não faz parte do pedido atual." };
  const { data, error } = await supabase
    .from("purchase_items")
    .update({ quantity: parsed.data.quantity, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.item_id)
    .select("id");
  if (error || !data || data.length === 0) return { error: "Não foi possível salvar. Verifique se você tem acesso ao menu Compras." };
  revalidatePath("/compras/materias-primas/relatorio");
  revalidatePath("/compras/materias-primas/recebimento");
  return { saved: 1 };
}

const addItemSchema = z.object({
  material_id: z.string().uuid(),
  supplier_id: z.string().uuid(),
  quantity: z.number().min(0).max(100_000_000).nullable(),
});

/** Inclui no pedido já finalizado um produto que não estava nele. */
export async function addOrderItem(input: unknown): Promise<PurchaseResult> {
  const { userId } = await requireComprasAccess("compras-materias");
  const parsed = addItemSchema.safeParse(input);
  if (!parsed.success) return { error: "Escolha o produto e o fornecedor." };
  const { material_id, supplier_id, quantity } = parsed.data;
  const supabase = await createClient();

  const order = await loadCurrentOrder(supabase);
  if (order.items.some((i) => i.materialId === material_id)) return { error: "Esse produto já está no pedido: ajuste a quantidade dele na lista." };
  // o mesmo item aguardando de uma compra anterior também não entra de novo (evita repetido no Recebimento)
  const { data: waiting } = await supabase.from("purchase_items").select("id").eq("status", "aguardando").eq("material_id", material_id).limit(1);
  if (waiting && waiting.length > 0) return { error: "Esse produto já está aguardando no Recebimento em tempo real." };

  const [{ data: material }, { data: supplier }] = await Promise.all([
    supabase.from("stock_materials").select("name, unit").eq("id", material_id).maybeSingle(),
    supabase.from("suppliers").select("name, default_lead_days").eq("id", supplier_id).maybeSingle(),
  ]);
  if (!material || !supplier) return { error: "Produto ou fornecedor não encontrado." };

  const today = fortalezaDateISO();
  let batchId = order.latestBatchId;
  if (!batchId) {
    const { data: batch, error: batchError } = await supabase.from("purchase_batches").insert({ purchase_date: today, finalized_by: userId }).select("id").single();
    if (batchError || !batch) return { error: "Não foi possível criar a compra." };
    batchId = batch.id as string;
  }
  const { data: last } = await supabase.from("purchase_items").select("position").eq("batch_id", batchId).order("position", { ascending: false }).limit(1).maybeSingle();

  const { error } = await supabase.from("purchase_items").insert({
    batch_id: batchId,
    material_id,
    name: String(material.name).replace(/^MP\s+/i, ""),
    supplier_id,
    supplier_name: supplier.name as string,
    quantity,
    unit: material.unit as string,
    position: Number(last?.position ?? -1) + 1,
    // igual ao pedido: o dia do pedido conta como dia 1
    expected_date: addDaysISO(today, Number(supplier.default_lead_days ?? 3) - 1),
  });
  if (error) return { error: "Não foi possível incluir o produto no pedido." };
  revalidatePath("/compras/materias-primas/relatorio");
  revalidatePath("/compras/materias-primas/recebimento");
  return { saved: 1 };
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
  // "continuar aguardando" não encerra o assunto: dá para decidir de novo
  const { data: previous } = await supabase
    .from("purchase_incidents")
    .select("id, cycle_id, kind, received_quantity, expected_date, days_late, resolution, new_expected_date, note, resolved_by, resolved_at")
    .eq("item_id", item_id)
    .maybeSingle();
  if (previous && previous.resolution !== "ainda_chega") return { error: "Esta incidência já recebeu devolutiva." };
  // o que ainda não chegou pode ser cancelado ou refeito mesmo antes do prazo
  const kind = incidentKind(source, today) ?? (item.status === "aguardando" ? ((previous?.kind as PurchaseIncidentKind | undefined) ?? "nao_entregue") : null);
  if (!kind) return { error: "Este item não tem mais incidência: atualize a tela." };
  if (!resolutionsFor(kind).includes(resolution as PurchaseIncidentResolution)) return { error: "Essa devolutiva não vale para este tipo de incidência." };
  if (resolution === "ainda_chega" && (!new_expected_date || new_expected_date < today)) return { error: "Informe a nova previsão de entrega (de hoje em diante)." };
  if ((resolution === "recomprar" || resolution === "trocar_fornecedor") && !item.material_id) return { error: "Este item não está mais na lista de matérias-primas." };

  // o registro entra primeiro: o índice único (e, ao decidir de novo, o filtro) impede duas devolutivas ao mesmo tempo
  const decision = {
    cycle_id: cycle.id as string,
    kind,
    received_quantity: receivedQuantity,
    expected_date: item.expected_date,
    days_late: kind === "nao_entregue" ? daysLate(source, today) : null,
    resolution,
    new_expected_date: resolution === "ainda_chega" ? (new_expected_date ?? null) : null,
    note: note ? note : null,
    resolved_by: userId,
    resolved_at: new Date().toISOString(),
  };
  const { data: incident, error: writeError } = previous
    ? await supabase.from("purchase_incidents").update(decision).eq("id", previous.id as string).eq("resolution", "ainda_chega").select("id").maybeSingle()
    : await supabase
        .from("purchase_incidents")
        .insert({
          ...decision,
          item_id,
          material_id: item.material_id,
          name: item.name,
          supplier_id: item.supplier_id,
          supplier_name: item.supplier_name,
          ordered_quantity: quantity,
          unit: item.unit,
        })
        .select("id")
        .single();
  if (writeError || !incident) return { error: writeError?.code === "23505" ? "Esta incidência já recebeu devolutiva." : "Não foi possível registrar a devolutiva." };

  const now = new Date().toISOString();
  let failed = false;
  if (resolution === "ainda_chega") {
    const { data } = await supabase
      .from("purchase_items")
      // o parecer vai para a observação do item, que é o que aparece no Recebimento em tempo real
      .update({ status: "aguardando", expected_date: new_expected_date, received_at: null, received_by: null, received_quantity: null, updated_at: now, ...(note ? { note } : {}) })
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
    // cancelado ou refeito sai do Recebimento; o que não chegou deixa de ficar "aguardando". A marca de atualização
    // faz as telas abertas do Recebimento se atualizarem
    if (!failed) {
      const { data } = await supabase
        .from("purchase_items")
        .update(item.status === "aguardando" ? { status: "faltou", received_at: now, received_by: userId, received_quantity: null, updated_at: now } : { updated_at: now })
        .eq("id", item_id)
        .select("id");
      failed = !data || data.length === 0;
    }
  }
  if (failed) {
    if (previous) await supabase.from("purchase_incidents").update(previous).eq("id", previous.id as string);
    else await supabase.from("purchase_incidents").delete().eq("id", incident.id as string);
    return { error: "Não foi possível aplicar a devolutiva. Verifique se você tem acesso ao menu Compras." };
  }

  revalidatePath("/compras/materias-primas/relatorio");
  revalidatePath("/compras/materias-primas/recebimento");
  return { saved: 1 };
}
