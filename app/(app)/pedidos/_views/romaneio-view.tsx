import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { requireUser } from "@/lib/auth/get-session";
import { loadUnitScope } from "@/lib/orders/unit-scope";
import { orderUnitOf, type OrdersContext } from "@/lib/orders/units";
import { PrintButton } from "@/components/orders/print-button";
import { StorePicker } from "@/components/orders/store-picker";
import { CollaboratorSheet, type CollaboratorSheetItem } from "@/components/orders/collaborator-sheet";
import { weekdayOfISODate, formatBrDate } from "@/lib/dates";
import { WEEKDAY_LABELS } from "@/lib/format/labels";
import { compareSectorNames } from "@/lib/format/sectors";
import { osorioCategoryOf, osorioCategoryRank } from "@/lib/orders/romaneio-category";
import type {
  Product,
  ProductionOrder,
  ProductionOrderContribution,
  Sector,
  Store,
  StoreProductMin,
  StoreStockReport,
} from "@/lib/types/database.types";

// how each sector is called on the store's delivery sheet
const GROUP_LABELS: Record<string, string> = { "Pão": "Pães", Confeitaria: "Confeitaria", Embalagens: "Embalagens" };

type Sheet = { key: string; title: string; stockSentAt: string | null; items: CollaboratorSheetItem[] };

/** "08/12/2026 às 15:30", no horário de Fortaleza */
function formatSentAt(iso: string): string {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit" }).format(d);
  return `${date} às ${time}`;
}

export async function RomaneioView({
  ctx,
  searchParams,
}: {
  ctx: OrdersContext;
  searchParams: Promise<{ date?: string; loja?: string }>;
}) {
  await requireUser();
  const { date, loja: storeParam } = await searchParams;
  const supabase = await createClient();

  if (!date) {
    return <p className="p-6 text-sm text-neutral-500">Informe a data (?date=AAAA-MM-DD) na URL.</p>;
  }

  // only the orders of this screen's unit, so each store's sheet lists just its own products
  const scope = await loadUnitScope(supabase, ctx);
  const { data: orders } = await supabase
    .from("production_orders")
    .select("*")
    .eq("source", "auto_route")
    .in("sector_id", [...scope.sectorIds])
    .eq("delivery_date", date)
    .in("status", ["pending", "in_progress", "completed"]);

  const allOrdersList = (orders ?? []) as ProductionOrder[];
  const orderIds = allOrdersList.map((o) => o.id);
  const productIds = allOrdersList.map((o) => o.product_id);

  const [{ data: allContributions }, { data: products }, { data: sectors }] = await Promise.all([
    orderIds.length
      ? supabase.from("production_order_contributions").select("*").in("order_id", orderIds)
      : Promise.resolve({ data: [] as ProductionOrderContribution[] }),
    productIds.length
      ? supabase.from("products").select("*").in("id", productIds)
      : Promise.resolve({ data: [] as Product[] }),
    supabase.from("sectors").select("id, name"),
  ]);
  const sectorNameById = Object.fromEntries(((sectors ?? []) as Pick<Sector, "id" | "name">[]).map((x) => [x.id, x.name]));

  // Osório por marca: só as lojas da marca da aba (no Rui e na visão geral nada muda)
  const contributionsList = ctx.brand
    ? ((allContributions ?? []) as ProductionOrderContribution[]).filter((c) => scope.storeIds.has(c.store_id))
    : ((allContributions ?? []) as ProductionOrderContribution[]);
  const ordersList = allOrdersList;
  const storeIds = [...new Set(contributionsList.map((c) => c.store_id))];
  const { data: stores } = storeIds.length
    ? await supabase.from("stores").select("*").in("id", storeIds)
    : { data: [] as Store[] };

  // Osório: ao lado do pedido, o estoque que a loja informou e o mínimo dela (só informação, o pedido é o que importa).
  // Lidos com o acesso do sistema: o estoque informado e os mínimos são restritos a administradores, mas a folha é de quem separa.
  const reportedByReport = new Map<string, number>();
  const sentAtByReport = new Map<string, string>();
  const minByStoreProduct = new Map<string, number>();
  if (!ctx.bySector && contributionsList.length) {
    const admin = createAdminClient();
    const reportIds = [...new Set(contributionsList.map((c) => c.report_id).filter((id): id is string => !!id))];
    const chunks: string[][] = [];
    for (let i = 0; i < reportIds.length; i += 100) chunks.push(reportIds.slice(i, i + 100));
    const [reportChunks, mins] = await Promise.all([
      Promise.all(
        chunks.map((ids) => admin.from("store_stock_reports").select("id, quantity_reported, created_at").in("id", ids))
      ),
      fetchAll<Pick<StoreProductMin, "store_id" | "product_id" | "min_quantity">>((from, to) =>
        admin
          .from("store_product_mins")
          .select("store_id, product_id, min_quantity")
          .in("store_id", storeIds)
          .order("store_id")
          .order("product_id")
          .range(from, to)
      ),
    ]);
    for (const { data } of reportChunks) {
      for (const r of (data ?? []) as Pick<StoreStockReport, "id" | "quantity_reported" | "created_at">[]) {
        reportedByReport.set(r.id, Number(r.quantity_reported));
        sentAtByReport.set(r.id, r.created_at);
      }
    }
    for (const m of mins) minByStoreProduct.set(`${m.store_id}:${m.product_id}`, Number(m.min_quantity));
  }

  const productsById = Object.fromEntries(((products ?? []) as Product[]).map((p) => [p.id, p]));
  const ordersById = Object.fromEntries(ordersList.map((o) => [o.id, o]));
  const storesById = Object.fromEntries(((stores ?? []) as Store[]).map((s) => [s.id, s]));

  const itemsByStore = new Map<string, (CollaboratorSheetItem & { groupKey?: string })[]>();
  for (const contribution of contributionsList) {
    const order = ordersById[contribution.order_id];
    const product = order ? productsById[order.product_id] : undefined;
    if (!order || !product) continue;

    const list = itemsByStore.get(contribution.store_id) ?? [];
    const sectorName = sectorNameById[product.sector_id] ?? "Outros";
    list.push({
      id: contribution.order_id,
      name: product.name,
      code: product.sku,
      unit: orderUnitOf(product),
      quantity: contribution.quantity,
      reported: contribution.report_id ? (reportedByReport.get(contribution.report_id) ?? null) : null,
      min: minByStoreProduct.get(`${contribution.store_id}:${order.product_id}`) ?? null,
      // Rui: um bloco por setor. Osório: blocos por categoria (salgados, pães, proteínas...), na ordem de osorioCategoryRank
      group: ctx.bySector ? (GROUP_LABELS[sectorName] ?? sectorName) : osorioCategoryOf(sectorName, product.name),
      groupKey: ctx.bySector ? sectorName : String(osorioCategoryRank(osorioCategoryOf(sectorName, product.name))),
    });
    itemsByStore.set(contribution.store_id, list);
  }

  // grouped by category (Pães, Bolos e confeitaria, Embalagens), alphabetical inside each
  const sortByName = (items: (CollaboratorSheetItem & { groupKey?: string })[]) =>
    [...items].sort(
      (a, b) => compareSectorNames(a.groupKey ?? "", b.groupKey ?? "") || a.name.localeCompare(b.name)
    );

  // Osório: quando a loja enviou a contagem que gerou esta ordem (o relato mais recente entre os que entraram nos pedidos dela)
  const sentAtByStore = new Map<string, string>();
  for (const c of contributionsList) {
    const sentAt = c.report_id ? sentAtByReport.get(c.report_id) : undefined;
    if (!sentAt) continue;
    const current = sentAtByStore.get(c.store_id);
    if (!current || new Date(sentAt) > new Date(current)) sentAtByStore.set(c.store_id, sentAt);
  }

  const sheets: Sheet[] = storeIds
    .map((storeId) => ({
      key: storeId,
      title: storesById[storeId]?.name ?? "—",
      stockSentAt: sentAtByStore.get(storeId) ?? null,
      items: sortByName(itemsByStore.get(storeId) ?? []),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));

  // ?loja=id1,id2: só essas lojas (sem o parâmetro, ou sem nenhuma loja válida nele, são todas)
  const wantedStores = new Set((storeParam ?? "").split(",").filter(Boolean));
  const filtered = wantedStores.size ? sheets.filter((s) => wantedStores.has(s.key)) : sheets;
  const visibleSheets = filtered;

  const subtitle = `Romaneio de entrega · ${WEEKDAY_LABELS[weekdayOfISODate(date)]}, ${formatBrDate(date)}`;

  const pickerOptions = sheets.map((s) => ({ value: s.key, label: s.title }));

  return (
    <div className="space-y-6 p-6 print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`${ctx.basePath}/dia`} className="text-sm font-medium text-orange-700 hover:text-orange-800">
          ← Voltar
        </Link>
        <div className="flex items-center gap-2">
          <StorePicker date={date} options={pickerOptions} basePath={ctx.basePath} />
          <PrintButton />
        </div>
      </div>

      {visibleSheets.length === 0 && (
        <p className="text-sm text-neutral-500">Nenhum pedido para esta data.</p>
      )}

      {visibleSheets.map((sheet, index) => (
        <CollaboratorSheet
          key={sheet.key}
          subtitle={subtitle}
          stockSentNote={sheet.stockSentAt ? `Estoque da loja enviado em ${formatSentAt(sheet.stockSentAt)}` : undefined}
          title={sheet.title}
          items={sheet.items}
          isFirst={index === 0}
          checkColumnLabel="Recebido ✓"
          stockColumns={!ctx.bySector}
        />
      ))}
    </div>
  );
}
