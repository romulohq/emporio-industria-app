import { formatQuantity } from "@/lib/format/labels";

export type CollaboratorSheetItem = {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  /** product code printed before the name; the column appears when any item has one */
  code?: string | null;
  /** optional category; when set, items are listed under a heading per category, in the order given */
  group?: string;
  /** estoque que a loja informou e o mínimo dela, só para consulta (aparecem quando a folha pede as colunas de estoque) */
  reported?: number | null;
  min?: number | null;
};

type Row = { kind: "heading"; label: string } | { kind: "item"; item: CollaboratorSheetItem };

// An A4 portrait sheet holds ~24 comfortable rows or ~36 dense ones in a single column; beyond that
// the list is split into two side-by-side columns so one store/person always fits on one sheet.
const COMFORTABLE_MAX = 24;
const SINGLE_COLUMN_MAX = 36;

function buildRows(items: CollaboratorSheetItem[]): Row[] {
  if (!items.some((i) => i.group)) return items.map((item) => ({ kind: "item", item }));
  const rows: Row[] = [];
  let current: string | undefined;
  for (const item of items) {
    if (item.group && item.group !== current) {
      rows.push({ kind: "heading", label: item.group });
      current = item.group;
    }
    rows.push({ kind: "item", item });
  }
  return rows;
}

/** Splits rows into balanced columns without leaving a category heading alone at the bottom of one. */
function splitRows(rows: Row[], columns: number): Row[][] {
  if (columns === 1) return [rows];
  const size = Math.ceil(rows.length / columns);
  const chunks: Row[][] = [];
  let start = 0;
  for (let c = 0; c < columns; c++) {
    let end = c === columns - 1 ? rows.length : Math.min(rows.length, start + size);
    if (end < rows.length && rows[end - 1]?.kind === "heading") end -= 1;
    chunks.push(rows.slice(start, end));
    start = end;
  }
  return chunks;
}

export function CollaboratorSheet({
  subtitle,
  title,
  items,
  isFirst,
  checkColumnLabel = "Feito ✓",
  stockColumns = false,
  stockSentNote,
}: {
  subtitle: string;
  /** Osório: quando a loja enviou a contagem de estoque que gerou esta ordem; vai logo abaixo do subtítulo */
  stockSentNote?: string;
  title: string;
  items: CollaboratorSheetItem[];
  isFirst: boolean;
  checkColumnLabel?: string;
  /** mostra "Estoque informado" e "Mínimo" (discretos) antes da quantidade a enviar, que fica em destaque */
  stockColumns?: boolean;
}) {
  const rows = buildRows(items);
  const dense = rows.length > COMFORTABLE_MAX;
  // com as colunas de estoque a folha fica larga demais para dividir em duas: segue em uma coluna, com linhas mais baixas
  const columns = !stockColumns && rows.length > SINGLE_COLUMN_MAX ? 2 : 1;
  const compact = stockColumns && rows.length > SINGLE_COLUMN_MAX;
  const chunks = splitRows(rows, columns);
  // Osório (colunas de estoque): a coluna de código fica sempre na folha, mesmo enquanto os códigos não foram cadastrados
  const showCode = stockColumns || items.some((i) => i.code);
  const span = (showCode ? 4 : 3) + (stockColumns ? 2 : 0);
  const quantityLabel = stockColumns ? "Pedido" : "Qtd.";
  // colunas de consulta: letra pequena e cinza, para a quantidade a enviar ser a que chama a atenção
  const infoHead = `w-px whitespace-nowrap border border-orange-100 text-center font-medium leading-tight text-neutral-500 ${compact ? "px-1.5 py-0.5 text-[10px] leading-[10.5px]" : dense ? "px-1.5 py-1 text-[10px]" : "px-2 py-2 text-[11px] print:py-1.5"}`;
  const infoCell = `w-px whitespace-nowrap border border-neutral-200 text-center tabular-nums text-neutral-400 ${compact ? "px-1.5 py-px text-[10px] leading-[10.5px]" : dense ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-2 text-xs print:py-1.5"}`;
  const showQty = (value: number | null | undefined, unit: string) => (value === null || value === undefined ? "—" : formatQuantity(value, unit));

  const cell = compact
    ? "px-2 py-px text-[10px] leading-[10.5px]"
    : dense
      ? "px-2 py-0.5 text-[11px] leading-tight"
      : "px-3 py-2 print:py-1.5";
  // the code column only needs the width of the code itself
  const codeCell = cell.replace(/px-\d/, "px-1.5");
  const headCell = compact ? "px-2 py-0.5 text-[10px] leading-[10.5px]" : dense ? "px-2 py-1 text-[11px]" : "px-3 py-2 print:py-1.5";

  return (
    <section className={isFirst ? "collaborator-sheet" : "collaborator-sheet break-before-page"}>
      <div className="border-b-2 border-orange-600 pb-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-600 text-xs font-extrabold text-white">
            EP
          </span>
          <span className="text-sm font-extrabold text-neutral-900">Empório do Pão — Ordem de Produção</span>
        </div>
        <p className="mt-1 text-sm text-neutral-600">{subtitle}</p>
        {stockSentNote && <p className="text-sm font-medium text-neutral-700">{stockSentNote}</p>}
        <p className="mt-2 text-xl font-black uppercase tracking-wide text-neutral-900">{title}</p>
      </div>

      <div className={columns === 2 ? "mt-3 grid grid-cols-2 gap-4" : "mt-3"}>
        {chunks.map((chunk, index) => (
          <table key={index} className="w-full self-start border-collapse text-sm">
            <thead>
              <tr className="bg-orange-50">
                {showCode && (
                  <th
                    className={`w-px whitespace-nowrap border border-orange-100 text-left font-semibold text-neutral-900 ${headCell.replace(/px-\d/, "px-1.5")}`}
                  >
                    Cód.
                  </th>
                )}
                <th className={`border border-orange-100 text-left font-semibold text-neutral-900 ${headCell}`}>
                  Produto
                </th>
                {stockColumns && <th className={infoHead}>Estoque informado</th>}
                {stockColumns && <th className={infoHead}>Mínimo</th>}
                <th className={`border border-orange-100 text-right font-semibold text-neutral-900 ${headCell}`}>
                  {quantityLabel}
                </th>
                <th
                  className={`border border-orange-100 text-center font-semibold text-neutral-900 ${headCell} ${
                    columns === 2 ? "w-14" : "w-24"
                  }`}
                >
                  {checkColumnLabel}
                </th>
              </tr>
            </thead>
            <tbody>
              {chunk.map((row, rowIndex) =>
                row.kind === "heading" ? (
                  <tr key={`h-${rowIndex}`} className="break-inside-avoid">
                    <td
                      colSpan={span}
                      className={`border border-neutral-400 bg-neutral-300 px-2 font-bold uppercase tracking-wider text-neutral-900 [-webkit-print-color-adjust:exact] [print-color-adjust:exact] ${compact ? "py-px text-[10px] leading-[10.5px]" : "py-1 text-[11px]"}`}
                    >
                      {row.label}
                    </td>
                  </tr>
                ) : (
                  <tr key={row.item.id} className="break-inside-avoid">
                    {showCode && (
                      <td
                        className={`w-px whitespace-nowrap border border-neutral-200 tabular-nums text-neutral-600 ${codeCell}`}
                      >
                        {row.item.code ?? ""}
                      </td>
                    )}
                    <td className={`border border-neutral-200 font-medium text-neutral-900 ${cell}`}>
                      {row.item.name}
                    </td>
                    {stockColumns && <td className={infoCell}>{showQty(row.item.reported, row.item.unit)}</td>}
                    {stockColumns && <td className={infoCell}>{showQty(row.item.min, row.item.unit)}</td>}
                    <td
                      className={`whitespace-nowrap border border-neutral-200 text-right font-bold text-neutral-900 ${cell}`}
                    >
                      {formatQuantity(row.item.quantity, row.item.unit)}
                    </td>
                    <td className={`border border-neutral-200 text-center text-neutral-300 ${cell}`}>☐</td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        ))}
      </div>

      <div className={`text-sm text-neutral-600 ${compact ? "mt-2" : "mt-3"}`}>
        <p>
          Total de itens: <span className="font-bold text-neutral-900">{items.length}</span>
        </p>
      </div>
      <div className={`flex items-end gap-2 text-sm text-neutral-600 ${compact ? "mt-3" : "mt-6"}`}>
        <span>Assinatura/visto:</span>
        <span className="flex-1 border-b border-neutral-400" />
      </div>
    </section>
  );
}
