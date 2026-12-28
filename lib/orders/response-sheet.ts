/**
 * Folha de um envio de loja da Fábrica Osório no mesmo formato do romaneio: só o que precisa ser separado,
 * em blocos por categoria, para conferir ou separar de novo um pedido atrasado.
 */
import { formatBrDate, weekdayOfISODate } from "@/lib/dates";
import { WEEKDAY_LABELS } from "@/lib/format/labels";
import { compareSectorNames } from "@/lib/format/sectors";
import { osorioCategoryOf, osorioCategoryRank } from "@/lib/orders/romaneio-category";

export type ResponseSheetItem = {
  reportId: string;
  code: string | null;
  productName: string;
  sectorName: string;
  unit: string;
  /** estoque que a loja informou */
  quantity: number;
  minQuantity: number | null;
  /** faltante (mínimo − informado); null quando a loja não tem mínimo do produto */
  toProduce: number | null;
};

/** "08/12/2026 às 15:30", no horário de Fortaleza */
export function formatSentAt(iso: string): string {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit" }).format(d);
  return `${date} às ${time}`;
}

export function romaneioSubtitle(deliveryDate: string | null): string {
  if (!deliveryDate) return "Romaneio de entrega";
  return `Romaneio de entrega · ${WEEKDAY_LABELS[weekdayOfISODate(deliveryDate)]}, ${formatBrDate(deliveryDate)}`;
}

export function responseSheet(storeName: string, sentAt: string, deliveryDate: string | null, items: ResponseSheetItem[]) {
  const rows = items
    .filter((i) => (i.toProduce ?? 0) > 0)
    .map((i) => ({ item: i, category: osorioCategoryOf(i.sectorName, i.productName) }))
    .sort(
      (a, b) =>
        compareSectorNames(String(osorioCategoryRank(a.category)), String(osorioCategoryRank(b.category))) ||
        a.item.productName.localeCompare(b.item.productName)
    );

  return {
    subtitle: romaneioSubtitle(deliveryDate),
    stockSentNote: `Estoque da loja enviado em ${formatSentAt(sentAt)}`,
    title: storeName,
    items: rows.map(({ item, category }) => ({
      id: item.reportId,
      name: item.productName,
      code: item.code,
      unit: item.unit,
      quantity: item.toProduce ?? 0,
      reported: item.quantity,
      min: item.minQuantity,
      group: category,
    })),
  };
}

export type ResponseSheet = ReturnType<typeof responseSheet>;
