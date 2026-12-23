"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Pencil, Printer } from "lucide-react";
import { saveHortifrutiCount, saveHortifrutiMins } from "@/app/(app)/compras/hortifrut/actions";
import { CoverageBar } from "@/components/stock/coverage-bar";
import { parseQuantity } from "@/lib/compras/stock-materials";
import { coverageOf } from "@/lib/stock/coverage";

export type CountRow = { id: string; name: string; unit: string; min: number | null; quantity: number | null; lastDate: string | null; lastQuantity: number | null };

const toNumber = (v: string) => Number(v.trim().replace(",", "."));
const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
const brDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** The day's hortifruti stock: type a quantity and it is saved on its own a moment later. */
export function HortifrutCountForm({
  date,
  rows,
  canEdit,
}: {
  date: string;
  rows: CountRow[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const initial = Object.fromEntries(rows.map((r) => [r.id, r.quantity === null ? "" : String(r.quantity).replace(".", ",")]));
  const [values, setValues] = useState<Record<string, string>>(initial);
  const valuesRef = useRef(initial);
  const savedRef = useRef<Record<string, number>>(
    Object.fromEntries(rows.filter((r) => r.quantity !== null).map((r) => [r.id, r.quantity as number]))
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const pending = () =>
    Object.entries(valuesRef.current)
      .map(([id, v]) => ({ raw_material_id: id, text: v.trim(), quantity: toNumber(v) }))
      .filter((e) => e.text !== "" && Number.isFinite(e.quantity) && e.quantity >= 0 && savedRef.current[e.raw_material_id] !== e.quantity)
      .map(({ raw_material_id, quantity }) => ({ raw_material_id, quantity }));

  async function flush() {
    if (busy.current) return;
    busy.current = true;
    setStatus("saving");
    try {
      for (let batch = pending(); batch.length > 0; batch = pending()) {
        const result = await saveHortifrutiCount({ date, entries: batch });
        if (result.error) {
          setError(result.error);
          setStatus("error");
          return;
        }
        for (const e of batch) savedRef.current[e.raw_material_id] = e.quantity;
      }
      setError(null);
      setStatus("saved");
    } catch {
      setError("Sem conexão: a contagem será salva na próxima alteração.");
      setStatus("error");
    } finally {
      busy.current = false;
    }
  }

  function change(id: string, value: string) {
    valuesRef.current = { ...valuesRef.current, [id]: value };
    setValues(valuesRef.current);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  }

  // estoque mínimo: digitado no modo de edição e salvo de uma vez, como no estoque de congelados
  const [mins, setMins] = useState<Record<string, number | null>>(() => Object.fromEntries(rows.map((r) => [r.id, r.min])));
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [minsSaving, setMinsSaving] = useState(false);
  const [minsMessage, setMinsMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const editing = draft !== null;

  const asText = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));
  const changedMins = () =>
    Object.entries(draft ?? {})
      .map(([id, text]) => ({ raw_material_id: id, text: text.trim(), min_quantity: text.trim() === "" ? null : parseQuantity(text) }))
      .filter((e) => !(e.text !== "" && e.min_quantity === null) && e.min_quantity !== mins[e.raw_material_id]);

  function startEditing() {
    setDraft(Object.fromEntries(rows.map((r) => [r.id, asText(mins[r.id])])));
    setMinsMessage(null);
  }

  async function saveMins() {
    if (Object.values(draft ?? {}).some((t) => t.trim() !== "" && parseQuantity(t) === null)) {
      setMinsMessage({ ok: false, text: "Há um mínimo inválido: use só números." });
      return;
    }
    const changed = changedMins();
    if (changed.length === 0) {
      setDraft(null);
      return;
    }
    setMinsSaving(true);
    const result = await saveHortifrutiMins(changed.map(({ raw_material_id, min_quantity }) => ({ raw_material_id, min_quantity })));
    setMinsSaving(false);
    if (result.error) {
      setMinsMessage({ ok: false, text: result.error });
      return;
    }
    setMins((cur) => ({ ...cur, ...Object.fromEntries(changed.map((e) => [e.raw_material_id, e.min_quantity])) }));
    setDraft(null);
    setMinsMessage({ ok: true, text: "Estoques mínimos salvos." });
    router.refresh();
  }

  // folha impressa: a contagem que está na tela (com o que acabou de ser digitado), em ordem alfabética
  const printable = [...rows].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const valueText = (row: CountRow) => {
    const text = (values[row.id] ?? "").trim();
    const n = toNumber(text);
    return text !== "" && Number.isFinite(n) ? fmt(n) : "—";
  };
  const twoColumns = printable.length > 30;
  const dateBr = `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;

  return (
    <div className="space-y-4">
    <div className="space-y-3 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-neutral-600">
          Data da contagem
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && router.push(`/compras/hortifrut?data=${e.target.value}`)}
            className="rounded-md border border-neutral-300 px-2 py-1 text-sm text-neutral-900"
          />
        </label>
        <div className="ml-auto flex items-center gap-2">
          {!editing && (
            <button type="button" onClick={startEditing} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
              <Pencil className="h-4 w-4" />
              Editar mínimos
            </button>
          )}
          {editing && (
            <>
              <button type="button" onClick={() => setDraft(null)} disabled={minsSaving} className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
                Cancelar
              </button>
              <button type="button" onClick={saveMins} disabled={minsSaving} className="rounded-lg bg-orange-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
                {minsSaving ? "Salvando..." : "Salvar mínimos"}
              </button>
            </>
          )}
        </div>
        <span className="text-xs">
          {status === "saving" && <span className="text-neutral-500">Salvando automaticamente...</span>}
          {status === "saved" && <span className="text-green-700">Contagem salva automaticamente.</span>}
          {status === "error" && error && <span className="text-red-600">{error}</span>}
        </span>
      </div>

      {editing && <p className="rounded-md bg-orange-50 px-3 py-2 text-xs text-orange-800">Digite o <b>mínimo</b> de cada item e salve. Em branco = item sem mínimo.</p>}
      {minsMessage && <p className={`text-sm ${minsMessage.ok ? "text-green-700" : "text-red-600"}`}>{minsMessage.text}</p>}

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-2">Matéria-prima</th>
              <th className="px-3 py-2 text-right">Mínimo</th>
              <th className="px-3 py-2">Quantidade em estoque</th>
              <th className="px-3 py-2">Unidade</th>
              <th className="w-[25%] min-w-52 px-3 py-2">Abastecimento</th>
              <th className="px-4 py-2">Última contagem</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const min = mins[row.id];
              const text = (values[row.id] ?? "").trim();
              const stock = toNumber(text);
              const cov = min !== null && text !== "" && Number.isFinite(stock) ? coverageOf(stock, min) : null;
              return (
              <tr key={row.id} className="border-t border-neutral-100">
                <td className="px-4 py-1.5 font-medium text-neutral-800">{row.name.replace(/^MP\s+/i, "")}</td>
                <td className="px-3 py-1.5 text-right tabular-nums text-neutral-600">
                  {editing ? (
                    <input
                      value={draft[row.id] ?? ""}
                      onChange={(e) => setDraft((cur) => ({ ...cur, [row.id]: e.target.value }))}
                      inputMode="decimal"
                      aria-label={`Mínimo de ${row.name}`}
                      className="w-24 rounded-md border border-orange-300 bg-orange-50/40 px-2 py-1 text-right text-base tabular-nums focus:border-orange-500 focus:outline-none sm:text-sm"
                    />
                  ) : min === null ? (
                    <span className="text-neutral-300">—</span>
                  ) : (
                    fmt(min)
                  )}
                </td>
                <td className="px-3 py-1.5">
                  <input
                    value={values[row.id] ?? ""}
                    onChange={(e) => change(row.id, e.target.value)}
                    inputMode="decimal"
                    disabled={!canEdit}
                    aria-label={`Quantidade de ${row.name}`}
                    className="w-28 rounded-md border border-neutral-300 px-2 py-1 text-right text-base tabular-nums focus:border-orange-500 focus:outline-none disabled:bg-neutral-50 sm:text-sm"
                    data-row={index}
                  />
                </td>
                <td className="px-3 py-1.5 text-neutral-500">{row.unit}</td>
                <td className="px-3 py-1.5">{cov && cov.ratio !== null ? <CoverageBar ratio={cov.ratio} level={cov.level} /> : <span className="text-neutral-300">—</span>}</td>
                <td className="px-4 py-1.5 text-xs text-neutral-400">
                  {row.lastDate ? `${fmt(row.lastQuantity ?? 0)} ${row.unit} em ${brDate(row.lastDate)}` : "—"}
                </td>
              </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-neutral-500">
                  Nenhuma matéria-prima da categoria hortifrut cadastrada.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>

    <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white p-4 print:hidden">
      <div>
        <h2 className="text-sm font-semibold text-neutral-900">Imprimir estoque do hortifrut</h2>
        <p className="text-xs text-neutral-500">Folha com a contagem de {dateBr}, em ordem alfabética, pronta para imprimir ou salvar em PDF.</p>
      </div>
      <button
        type="button"
        onClick={() => window.print()}
        disabled={rows.length === 0}
        className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-orange-700 disabled:opacity-50"
      >
        <Printer className="h-4 w-4" />
        Imprimir estoque
      </button>
    </section>

    {/* a folha só existe no papel */}
    <section className="hidden print:block">
      <style>{"@media print { @page { size: A4 portrait; margin: 10mm; } * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }"}</style>
      <header className="flex items-center justify-between pb-[3.5mm]" style={{ borderBottom: "0.5mm solid #6b5be6" }}>
        <Image src="/fabri-logo.png" alt="Fabri — sistema de gestão" width={1060} height={236} className="h-[8mm] w-auto" />
        <div className="text-right">
          <h1 className="text-[4.6mm] font-semibold leading-tight text-neutral-900">Estoque de hortifrut</h1>
          <p className="text-[3.1mm] text-[#6b7390]">Contagem de {dateBr}</p>
        </div>
      </header>
      <div className={twoColumns ? "mt-[3mm] columns-2 gap-[8mm]" : "mt-[3mm]"}>
        <table className="w-full border-collapse text-[3.3mm]">
          <thead>
            <tr className="text-left text-[2.8mm] uppercase tracking-wide text-[#6b5be6]">
              <th className="border-b border-[#c9c4f5] py-[1mm] font-medium">Matéria-prima</th>
              <th className="border-b border-[#c9c4f5] py-[1mm] text-right font-medium">Mín.</th>
              <th className="border-b border-[#c9c4f5] py-[1mm] text-right font-medium">Estoque</th>
              <th className="w-[12mm] border-b border-[#c9c4f5] py-[1mm] pl-[2mm] font-medium">Un.</th>
            </tr>
          </thead>
          <tbody>
            {printable.map((row) => (
              <tr key={row.id} className="break-inside-avoid">
                <td className="border-b border-neutral-200 py-[1.1mm] text-neutral-900">{row.name.replace(/^MP\s+/i, "")}</td>
                <td className="border-b border-neutral-200 py-[1.1mm] text-right tabular-nums text-neutral-500">{mins[row.id] === null ? "—" : fmt(mins[row.id] as number)}</td>
                <td className="border-b border-neutral-200 py-[1.1mm] text-right font-semibold tabular-nums text-neutral-900">{valueText(row)}</td>
                <td className="border-b border-neutral-200 py-[1.1mm] pl-[2mm] text-neutral-500">{row.unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-[5mm] text-center text-[2.8mm] text-[#6b7390]">Fabri · Sistema de gestão · {printable.length} itens</p>
    </section>
    </div>
  );
}
