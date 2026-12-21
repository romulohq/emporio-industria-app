import { createAdminClient } from "@/lib/supabase/admin";
import { StockReportForm, type ReportProduct } from "@/components/public/stock-report-form";
import { submitStockReport } from "./actions";
import { computeCurrentCycle, isCycleLate } from "@/lib/delivery-schedule";
import { loadOsorioScope, ruleForStore } from "@/lib/orders/osorio-scope";
import { COOK_CHILL_LABEL, nextCookChillDelivery, storeReceivesCookChill } from "@/lib/orders/cook-chill";
import { formatBrDate } from "@/lib/dates";
import { WEEKDAY_LABELS } from "@/lib/format/labels";
import { compareSectorNames } from "@/lib/format/sectors";
import { orderUnitOf, OSORIO_ORDERS } from "@/lib/orders/units";
import { sectorShownToStore } from "@/lib/stores/brand";
import type { StoreDeliveryDay } from "@/lib/types/database.types";

export default async function RelatarEstoquePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = createAdminClient();

  const { data: store } = await admin
    .from("stores")
    .select("id, name, active, route_id")
    .eq("access_token", token)
    .single();

  if (!store || !store.active) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
        <div className="max-w-sm rounded-lg border border-neutral-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-neutral-900">Link inválido</h1>
          <p className="mt-2 text-sm text-neutral-500">
            Este link de relato de estoque não é válido ou a loja está inativa. Fale com o
            administrador para receber um novo link.
          </p>
        </div>
      </div>
    );
  }

  const { data: deliveryDays } = await admin
    .from("store_delivery_days")
    .select("*")
    .eq("store_id", store.id);

  // a Fábrica Osório fecha no fim de semana: a entrega de segunda tem prazo até o domingo 23:59
  const osorioScope = await loadOsorioScope(admin);
  const cycle = computeCurrentCycle(((deliveryDays ?? []) as StoreDeliveryDay[]).map((d) => d.weekday), new Date(), ruleForStore(osorioScope, store.id));

  // Osório: prazo vencido só vira um aviso para quem envia; o formulário continua liberado (o atraso fica registrado para o administrador)
  const { data: osorioUnit } = await admin.from("production_units").select("id").eq("slug", OSORIO_ORDERS.unitSlug).maybeSingle();
  const { data: osorioRoutes } = osorioUnit
    ? await admin.from("delivery_routes").select("id").eq("unit_id", osorioUnit.id)
    : { data: [] as { id: string }[] };
  const isOsorioStore = !!store.route_id && (osorioRoutes ?? []).some((r) => r.id === store.route_id);
  const sendingLate = isOsorioStore && cycle !== null && isCycleLate(cycle);

  const { data: mins } = await admin
    .from("store_product_mins")
    .select("product_id")
    .eq("store_id", store.id);

  const productIds = (mins ?? []).map((m) => m.product_id);

  const { data: products } = productIds.length
    ? await admin.from("products").select("*").in("id", productIds).eq("active", true).order("name")
    : { data: [] };

  const sectorIds = [...new Set((products ?? []).map((p) => p.sector_id))];
  const { data: sectors } = sectorIds.length
    ? await admin.from("sectors").select("id, name").in("id", sectorIds)
    : { data: [] };

  const sectorNameById = Object.fromEntries((sectors ?? []).map((s) => [s.id, s.name]));

  // Osório: as proteínas do Cook & Chill só entram no relato da entrega que tem Cook & Chill (grade de rotas)
  const storeDays = (deliveryDays ?? []) as StoreDeliveryDay[];
  const cookChillOpen = storeReceivesCookChill(storeDays, cycle?.deliveryWeekday);
  const cookChillProducts: ReportProduct[] = [];

  const groupsMap = new Map<string, ReportProduct[]>();
  for (const product of products ?? []) {
    if (isOsorioStore && product.cook_chill) {
      cookChillProducts.push({ id: product.id, name: product.name, unit: orderUnitOf(product) });
      continue;
    }
    const sectorName = sectorNameById[product.sector_id] ?? "Outros";
    // Empório Café (Osório) não vende pão: o setor de pães não entra no relato dessas lojas
    if (isOsorioStore && !sectorShownToStore(store.name, sectorName)) continue;
    const list = groupsMap.get(sectorName) ?? [];
    list.push({ id: product.id, name: product.name, unit: orderUnitOf(product) });
    groupsMap.set(sectorName, list);
  }
  const groups = [...groupsMap.entries()]
    .map(([sectorName, products]) => ({ sectorName, products }))
    .sort((x, y) => compareSectorNames(x.sectorName, y.sectorName)) as {
    sectorName: string;
    products: ReportProduct[];
    locked?: boolean;
    note?: string;
  }[];

  if (cookChillProducts.length > 0) {
    const next = cookChillOpen ? null : nextCookChillDelivery(storeDays);
    groups.push({
      sectorName: COOK_CHILL_LABEL,
      products: cookChillProducts,
      locked: !cookChillOpen,
      note: cookChillOpen
        ? undefined
        : `No próximo pedido você não receberá itens do Cook & Chill (proteínas do almoço).${
            next ? ` O próximo Cook & Chill chega na entrega de ${WEEKDAY_LABELS[next.weekday]}, ${formatBrDate(next.date)}.` : ""
          }`,
    });
  }

  const boundAction = submitStockReport.bind(null, token);

  return (
    <div className="min-h-screen bg-neutral-50 px-4 py-8 pb-[55vh] sm:pb-8">
      <div className="mx-auto max-w-xl space-y-6">
        <div>
          <h1 className="text-xl font-bold text-neutral-900">Relatar estoque — {store.name}</h1>
          <p className="text-sm text-neutral-500">
            Informe a quantidade que a loja TEM em estoque agora de cada produto. Não se preocupe
            se está alto ou baixo — o sistema calcula isso automaticamente.
          </p>
        </div>

        {cycle && (
          <div className="rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900">
            <p>
              Este pedido é para a entrega de{" "}
              <span className="font-semibold">
                {WEEKDAY_LABELS[cycle.deliveryWeekday]}, {formatBrDate(cycle.deliveryDate)}
              </span>
              .
            </p>
            <p>
              Enviar até{" "}
              <span className="font-semibold">
                {WEEKDAY_LABELS[cycle.sendWeekday]}, {formatBrDate(cycle.sendDate)}, às {cycle.deadlineTime}
              </span>
              .
            </p>
          </div>
        )}

        {sendingLate && groups.length > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-semibold">O prazo de envio desta entrega já passou.</p>
            <p>Você pode enviar normalmente: o pedido será registrado como enviado com atraso.</p>
          </div>
        )}

        {groups.length === 0 ? (
          <p className="text-sm text-neutral-500">
            Nenhum produto configurado para esta loja ainda. Fale com o administrador.
          </p>
        ) : (
          <StockReportForm groups={groups} action={boundAction} />
        )}
      </div>
    </div>
  );
}
