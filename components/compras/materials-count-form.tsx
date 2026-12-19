"use client";

import { enterGoesToNextField } from "@/lib/ui/enter-next-field";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Info, Link2, Pencil, Plus, Search, X } from "lucide-react";
import { CoverageBar } from "@/components/stock/coverage-bar";
import { saveMaterialCount, updateMaterialLimits } from "@/app/(app)/compras/materias-primas/actions";
import { coverageOf } from "@/lib/stock/coverage";
import { displayName, groupMaterials, parseQuantity, type MaterialRow } from "@/lib/compras/stock-materials";

const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

type Limit = { min: number; unit: string };
type Draft = { min: string; unit: string };

/**
 * Contagem do dia das matérias-primas (lista da planilha de compras): digita-se a quantidade e ela é salva sozinha
 * um instante depois; o mínimo e a medida podem ser editados no modo de edição.
 */
export function MaterialsCountForm({ date, rows, canAddMaterial = false }: { date: string; rows: MaterialRow[]; canAddMaterial?: boolean }) {
  const router = useRouter();

  // --- contagem (salvamento automático) ---
  const initial = Object.fromEntries(rows.map((r) => [r.id, r.quantity === null ? "" : String(r.quantity).replace(".", ",")]));
  const [values, setValues] = useState<Record<string, string>>(initial);
  const valuesRef = useRef(initial);
  const savedRef = useRef<Record<string, number>>(Object.fromEntries(rows.filter((r) => r.quantity !== null).map((r) => [r.id, r.quantity as number])));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const pending = () =>
    Object.entries(valuesRef.current)
      .map(([material_id, text]) => ({ material_id, quantity: parseQuantity(text) }))
      .filter((e): e is { material_id: string; quantity: number } => e.quantity !== null && savedRef.current[e.material_id] !== e.quantity);

  async function flush() {
    if (busy.current) return;
    busy.current = true;
    setStatus("saving");
    try {
      for (let batch = pending(); batch.length > 0; batch = pending()) {
        const result = await saveMaterialCount({ date, entries: batch });
        if (result.error) {
          setError(result.error);
          setStatus("error");
          return;
        }
        for (const e of batch) savedRef.current[e.material_id] = e.quantity;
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

  // --- mínimo e medida (modo de edição) ---
  const [saved, setSaved] = useState<Record<string, Limit>>(() => Object.fromEntries(rows.map((r) => [r.id, { min: r.min, unit: r.unit }])));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [limitsSaving, setLimitsSaving] = useState(false);
  const [limitsError, setLimitsError] = useState<string | null>(null);
  const [limitsSaved, setLimitsSaved] = useState(false);

  const limitOf = (id: string): Limit => {
    const base = saved[id];
    if (!editing) return base;
    const d = draft[id];
    if (!d) return base;
    const min = parseQuantity(d.min);
    return { min: min ?? base.min, unit: d.unit.trim() || base.unit };
  };

  const changed = useMemo(
    () =>
      Object.entries(draft)
        .map(([id, d]) => {
          const min = parseQuantity(d.min) ?? saved[id].min;
          const unit = d.unit.trim() || saved[id].unit;
          return { id, min_quantity: min, unit };
        })
        .filter((c) => c.min_quantity !== saved[c.id].min || c.unit !== saved[c.id].unit),
    [draft, saved]
  );

  function startEditing() {
    setDraft(Object.fromEntries(rows.map((r) => [r.id, { min: String(saved[r.id].min).replace(".", ","), unit: saved[r.id].unit }])));
    setLimitsError(null);
    setLimitsSaved(false);
    setEditing(true);
  }

  async function saveLimits() {
    setLimitsSaving(true);
    setLimitsError(null);
    const result = await updateMaterialLimits(changed);
    setLimitsSaving(false);
    if (result.error) {
      setLimitsError(result.error);
      return;
    }
    setSaved((prev) => ({ ...prev, ...Object.fromEntries(changed.map((c) => [c.id, { min: c.min_quantity, unit: c.unit }])) }));
    setEditing(false);
    setLimitsSaved(true);
    router.refresh();
  }

  // --- pesquisa e grupos recolhidos ---
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const needle = fold(query.trim());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const groups = useMemo(() => {
    const visible = needle ? rows.filter((r) => fold(displayName(r.name)).includes(needle)) : rows;
    return groupMaterials(visible);
  }, [rows, needle]);
  function toggle(name: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  const editField =
    "w-20 rounded-md border border-orange-300 bg-orange-50/40 px-2 py-1 text-right text-base tabular-nums focus:border-orange-500 focus:outline-none sm:text-sm";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* a explicação só aparece ao passar o mouse (ou focar) na data, para não ocupar a tela */}
        <div className="group relative">
          <label className="flex items-center gap-2 text-sm text-neutral-600">
            Data da contagem
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && router.push(`/compras/materias-primas?data=${e.target.value}`)}
              className="rounded-md border border-neutral-300 px-2 py-1 text-sm text-neutral-900"
            />
            <Info className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
          </label>
          <p
            role="tooltip"
            className="pointer-events-none absolute left-0 top-full z-20 mt-1.5 hidden w-80 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs leading-relaxed text-neutral-600 shadow-lg group-focus-within:block group-hover:block"
          >
            <strong className="font-semibold text-neutral-800">Última contagem:</strong> é o dia em que o estoque foi conferido. O que você digitar fica salvo
            neste dia, e o Relatório de compras sempre usa a contagem mais recente de cada item. Para ver ou corrigir outro dia, troque a data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {editing ? (
            <>
              <button
                type="button"
                onClick={() => setEditing(false)}
                disabled={limitsSaving}
                className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={saveLimits}
                disabled={limitsSaving || changed.length === 0}
                className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-orange-700 disabled:opacity-50"
              >
                {limitsSaving ? "Salvando..." : `Salvar alterações (${changed.length})`}
              </button>
            </>
          ) : (
            <>
              {canAddMaterial && (
                <Link
                  href="/produtos/materias-primas?nova=osorio"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  <Plus className="h-4 w-4" />
                  Adicionar matéria-prima
                </Link>
              )}
              <button
                type="button"
                onClick={startEditing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
              >
                <Pencil className="h-4 w-4" />
                Editar mínimos e medidas
              </button>
            </>
          )}
        </div>
      </div>

      {editing && (
        <p className="rounded-md bg-orange-50 px-3 py-2 text-xs text-orange-800">
          Modo de edição: altere o <b>mínimo</b> e a <b>medida</b> de qualquer item e salve. As contagens já registradas não mudam.
        </p>
      )}
      <div className="min-h-4 text-xs">
        {status === "saving" && <span className="text-neutral-500">Salvando automaticamente...</span>}
        {status === "saved" && <span className="text-green-700">Contagem salva automaticamente.</span>}
        {status === "error" && error && <span className="text-sm text-red-600">{error}</span>}
        {limitsError && <span className="text-sm text-red-600">{limitsError}</span>}
        {limitsSaved && !editing && <span className="text-sm text-green-700">Mínimos e medidas atualizados.</span>}
      </div>

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-2">
                <span className="inline-flex items-center gap-2">
                  Item
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen((o) => !o);
                      setQuery("");
                    }}
                    aria-pressed={searchOpen}
                    aria-label="Pesquisar item"
                    title="Pesquisar item"
                    tabIndex={-1}
                    className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                      searchOpen ? "bg-orange-100 text-orange-700" : "text-neutral-400 hover:bg-neutral-100 hover:text-orange-600"
                    }`}
                  >
                    <Search className="h-4 w-4" />
                  </button>
                  {searchOpen && (
                    <span className="relative flex items-center normal-case">
                      <input
                        autoFocus
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setSearchOpen(false);
                            setQuery("");
                          }
                          if (e.key === "Enter") e.preventDefault();
                        }}
                        placeholder="Pesquisar item"
                        aria-label="Pesquisar item"
                        className="w-52 rounded-md border border-neutral-300 bg-white py-1 pl-2 pr-7 text-base font-normal text-neutral-900 focus:border-orange-500 focus:outline-none sm:text-sm"
                      />
                      {query && (
                        <button
                          type="button"
                          onClick={() => setQuery("")}
                          aria-label="Limpar a pesquisa"
                          tabIndex={-1}
                          className="absolute right-1 rounded p-0.5 text-neutral-400 hover:text-neutral-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </span>
                  )}
                </span>
              </th>
              <th className="px-3 py-2 text-right">Mínimo</th>
              <th className="px-3 py-2">Medida</th>
              <th className="px-3 py-2">Contagem</th>
              <th className="w-[26%] min-w-52 px-4 py-2">Abastecimento</th>
            </tr>
          </thead>
          <tbody>
            {needle && groups.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-sm text-neutral-500">
                  Nenhum item encontrado para &ldquo;{query.trim()}&rdquo;.
                </td>
              </tr>
            )}
            {groups.map((group) => {
              const isCollapsed = !needle && collapsed.has(group.groupName);
              return (
                <GroupRows
                  key={group.groupName}
                  name={group.groupName}
                  rows={group.rows}
                  isCollapsed={isCollapsed}
                  onToggle={() => toggle(group.groupName)}
                  values={values}
                  change={change}
                  limitOf={limitOf}
                  editing={editing}
                  draft={draft}
                  setDraft={setDraft}
                  editField={editField}
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function GroupRows({
  name,
  rows,
  isCollapsed,
  onToggle,
  values,
  change,
  limitOf,
  editing,
  draft,
  setDraft,
  editField,
}: {
  name: string;
  rows: MaterialRow[];
  isCollapsed: boolean;
  onToggle: () => void;
  values: Record<string, string>;
  change: (id: string, value: string) => void;
  limitOf: (id: string) => Limit;
  editing: boolean;
  draft: Record<string, Draft>;
  setDraft: React.Dispatch<React.SetStateAction<Record<string, Draft>>>;
  editField: string;
}) {
  return (
    <>
      <tr className="bg-neutral-50/70">
        <td colSpan={5} className="p-0">
          <button
            type="button"
            onClick={onToggle}
            tabIndex={-1}
            aria-expanded={!isCollapsed}
            className="flex w-full items-center gap-1.5 px-4 py-2.5 text-left text-sm font-bold uppercase tracking-wide text-neutral-500 hover:text-neutral-700"
          >
            <ChevronRight className={`h-4 w-4 transition-transform ${isCollapsed ? "" : "rotate-90"}`} />
            {name}
            <span className="font-normal normal-case tracking-normal">· {rows.length} {rows.length === 1 ? "item" : "itens"}</span>
          </button>
        </td>
      </tr>
      {!isCollapsed &&
        rows.map((row) => {
          const { min, unit } = limitOf(row.id);
          const quantity = parseQuantity(values[row.id] ?? "");
          const cov = quantity === null ? null : coverageOf(quantity, min);
          return (
            <tr key={row.id} className="border-t border-neutral-100">
              <td className="px-4 py-1.5 text-neutral-800">
                <span className="inline-flex items-center gap-1.5">
                  {displayName(row.name)}
                  {row.rawMaterialName && (
                    <span title={`Vinculada à matéria-prima do cadastro: ${row.rawMaterialName}`} className="text-neutral-300">
                      <Link2 className="h-3.5 w-3.5" aria-label="Vinculada ao cadastro de matérias-primas" />
                    </span>
                  )}
                </span>
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums text-neutral-500">
                {editing ? (
                  <input
                    inputMode="decimal"
                    value={draft[row.id]?.min ?? ""}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [row.id]: { ...prev[row.id], min: e.target.value } }))}
                    aria-label={`Mínimo de ${displayName(row.name)}`}
                    className={editField}
                  />
                ) : (
                  fmt(min)
                )}
              </td>
              <td className="px-3 py-1.5 text-neutral-500">
                {editing ? (
                  <input
                    value={draft[row.id]?.unit ?? ""}
                    maxLength={12}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [row.id]: { ...prev[row.id], unit: e.target.value } }))}
                    aria-label={`Medida de ${displayName(row.name)}`}
                    className={`${editField} w-16 text-left`}
                  />
                ) : (
                  unit
                )}
              </td>
              <td className="px-3 py-1.5">
                <input
                  value={values[row.id] ?? ""}
                  onChange={(e) => change(row.id, e.target.value)}
                  onKeyDown={enterGoesToNextField}
                  data-count-field=""
                  inputMode="decimal"
                  aria-label={`Contagem de ${displayName(row.name)}`}
                  className="w-24 rounded-md border border-neutral-300 px-2 py-1 text-right text-base tabular-nums focus:border-orange-500 focus:outline-none sm:text-sm"
                />
              </td>
              <td className="px-4 py-1.5">
                {cov ? <CoverageBar ratio={cov.ratio} level={cov.level} /> : <span className="text-neutral-300">—</span>}
              </td>
            </tr>
          );
        })}
    </>
  );
}
