"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Calculator, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { deleteFormulation, saveFormulation } from "@/app/(app)/produtos/formulacoes/actions";
import { BASE_UNITS, LINE_UNITS, formatAmount, parsePositive, referenceProportion, scaleLines, type BaseUnit } from "@/lib/formulations/calc";

export type FormulationLine = { subproductId: string | null; rawMaterialId: string | null; quantity: number; unit: string };
export type FormulationView = { id: string; name: string; baseUnit: BaseUnit; baseRawMaterialId: string | null; notes: string | null; items: FormulationLine[] };
type RawOption = { id: string; name: string; unit: string };
type SubOption = { id: string; name: string; unit: string; lines: { rawMaterialId: string | null; quantity: number; unit: string }[] };

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 }).format(n);
const field =
  "rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-base focus:border-orange-600 focus:outline-none focus:ring-1 focus:ring-orange-600 sm:text-sm";
const baseLabel = (u: BaseUnit) => (u === "kg" ? "1 kg" : "1 peça");

/** Formulações: proporção de cada marinada/ingrediente para 1 kg (ou 1 peça) de um item base, com calculadora de quantidade. */
export function FormulationsManager({
  formulations,
  rawMaterials,
  subproducts,
  canEdit,
}: {
  formulations: FormulationView[];
  rawMaterials: RawOption[];
  subproducts: SubOption[];
  canEdit: boolean;
}) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<FormulationView | "new" | null>(null);
  const rawName = useMemo(() => new Map(rawMaterials.map((m) => [m.id, m.name])), [rawMaterials]);
  const subName = useMemo(() => new Map(subproducts.map((s) => [s.id, s.name])), [subproducts]);

  const needle = fold(query.trim());
  const visible = formulations.filter((f) => !needle || fold(`${f.name} ${f.baseRawMaterialId ? (rawName.get(f.baseRawMaterialId) ?? "") : ""}`).includes(needle));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar formulação" className={`${field} w-64 pl-8`} />
        </label>
        <span className="text-xs text-neutral-400">{formulations.length} formulações</span>
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-2 text-sm font-semibold text-white hover:bg-orange-700"
          >
            <Plus className="h-4 w-4" />
            Nova formulação
          </button>
        )}
      </div>

      {formulations.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 bg-white p-8 text-center text-sm text-neutral-500">
          Nenhuma formulação cadastrada ainda. Crie a primeira, por exemplo “Cupim marinado”: por 1 kg de carne, quanto de marinada usar.
        </p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-neutral-500">Nenhuma formulação encontrada.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((f) => (
            <FormulationCard key={f.id} f={f} rawName={rawName} subName={subName} canEdit={canEdit} onEdit={() => setEditing(f)} />
          ))}
        </div>
      )}

      {editing && (
        <FormulationEditor
          key={editing === "new" ? "new" : editing.id}
          initial={editing === "new" ? null : editing}
          rawMaterials={rawMaterials}
          subproducts={subproducts}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function FormulationCard({
  f,
  rawName,
  subName,
  canEdit,
  onEdit,
}: {
  f: FormulationView;
  rawName: Map<string, string>;
  subName: Map<string, string>;
  canEdit: boolean;
  onEdit: () => void;
}) {
  const router = useRouter();
  const [amountText, setAmountText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const amount = parsePositive(amountText);
  const unitWord = f.baseUnit === "kg" ? "kg" : "peças";
  const lineName = (l: FormulationLine) => (l.subproductId ? (subName.get(l.subproductId) ?? "Subproduto") : l.rawMaterialId ? (rawName.get(l.rawMaterialId) ?? "Matéria-prima") : "—");
  const scaled = amount ? scaleLines(f.items, amount) : null;

  function remove() {
    if (!window.confirm(`Excluir a formulação “${f.name}”?`)) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteFormulation(f.id);
      if (result.error) setError(result.error);
      else router.refresh();
    });
  }

  return (
    <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
      <header className="flex items-start gap-3 border-b border-neutral-100 bg-neutral-50/70 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-bold text-neutral-900">{f.name}</h3>
          <p className="text-xs text-neutral-500">
            Quantidades para <span className="font-semibold text-neutral-700">{baseLabel(f.baseUnit)}</span>
            {f.baseRawMaterialId ? ` de ${rawName.get(f.baseRawMaterialId) ?? "item base"}` : ""}
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={onEdit} title="Editar" className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700">
              <Pencil className="h-4 w-4" />
            </button>
            <button type="button" onClick={remove} disabled={pending} title="Excluir" className="rounded-lg p-1.5 text-neutral-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </header>

      <ul className="divide-y divide-neutral-100">
        {f.items.map((l, i) => {
          const per = formatAmount(l.quantity, l.unit);
          return (
            <li key={i} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
              <span className="min-w-0 truncate text-neutral-800">
                {lineName(l)}
                {l.subproductId && <span className="ml-2 rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-violet-600">marinada</span>}
              </span>
              <span className="shrink-0 tabular-nums text-neutral-500">
                <span className="text-base font-semibold text-neutral-900">{per.value}</span> {per.unit} <span className="text-xs">/ {baseLabel(f.baseUnit)}</span>
              </span>
            </li>
          );
        })}
      </ul>

      {/* calculadora: quanto de cada item para a quantidade que vai ser preparada */}
      <div className="border-t border-neutral-100 bg-orange-50/40 px-4 py-3">
        <label className="flex flex-wrap items-center gap-2 text-sm text-neutral-700">
          <Calculator className="h-4 w-4 text-orange-600" />
          Vou preparar
          <input
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            inputMode="decimal"
            placeholder={f.baseUnit === "kg" ? "ex.: 80" : "ex.: 120"}
            aria-label={`Quantidade de ${unitWord} a preparar`}
            className={`${field} w-24 text-right`}
          />
          <span className="font-medium">{unitWord}</span>
        </label>
        {scaled && (
          <ul className="mt-3 space-y-1.5">
            {scaled.map((l, i) => {
              const t = formatAmount(l.total, l.unit);
              return (
                <li key={i} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
                  <span className="min-w-0 truncate text-neutral-700">{lineName(l)}</span>
                  <span className="shrink-0 tabular-nums">
                    <span className="text-lg font-extrabold text-orange-700">{t.value}</span> <span className="text-neutral-500">{t.unit}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {(f.notes || error) && (
        <div className="space-y-1 border-t border-neutral-100 px-4 py-2 text-xs">
          {f.notes && <p className="text-neutral-500">{f.notes}</p>}
          {error && <p className="text-red-600">{error}</p>}
        </div>
      )}
    </section>
  );
}

type EditLine = { key: number; source: string; quantity: string; unit: string };

function FormulationEditor({
  initial,
  rawMaterials,
  subproducts,
  onClose,
}: {
  initial: FormulationView | null;
  rawMaterials: RawOption[];
  subproducts: SubOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? "");
  const [baseUnit, setBaseUnit] = useState<BaseUnit>(initial?.baseUnit ?? "kg");
  const [baseRaw, setBaseRaw] = useState(initial?.baseRawMaterialId ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [seq, setSeq] = useState(initial?.items.length ?? 1);
  const [lines, setLines] = useState<EditLine[]>(
    initial && initial.items.length > 0
      ? initial.items.map((l, i) => ({
          key: i,
          source: l.subproductId ? `s:${l.subproductId}` : `r:${l.rawMaterialId}`,
          quantity: String(l.quantity).replace(".", ","),
          unit: l.unit,
        }))
      : [{ key: 0, source: "", quantity: "", unit: "kg" }]
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const subById = useMemo(() => new Map(subproducts.map((s) => [s.id, s])), [subproducts]);

  function setLine(key: number, patch: Partial<EditLine>) {
    setLines((cur) => cur.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const items: { subproduct_id: string | null; raw_material_id: string | null; quantity: number; unit: string }[] = [];
    for (const l of lines) {
      if (!l.source) {
        setError("Escolha a marinada ou o ingrediente de cada linha (ou remova a linha vazia).");
        return;
      }
      const q = parsePositive(l.quantity);
      if (q === null) {
        setError("Informe uma quantidade maior que zero em cada linha.");
        return;
      }
      const [kind, id] = [l.source.slice(0, 1), l.source.slice(2)];
      items.push({ subproduct_id: kind === "s" ? id : null, raw_material_id: kind === "r" ? id : null, quantity: q, unit: l.unit });
    }
    startTransition(async () => {
      const result = await saveFormulation({ id: initial?.id ?? null, name, base_unit: baseUnit, base_raw_material_id: baseRaw || null, notes, items });
      if (result.error) {
        setError(result.error);
        return;
      }
      onClose();
      router.refresh();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="my-8 w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-neutral-900">{initial ? "Editar formulação" : "Nova formulação"}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block font-medium text-neutral-700">Nome</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Cupim marinado" className={`${field} w-full`} autoFocus />
          </label>
          <div className="text-sm">
            <span className="mb-1 block font-medium text-neutral-700">As quantidades abaixo são para…</span>
            <div className="inline-flex rounded-lg bg-neutral-100 p-0.5">
              {BASE_UNITS.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => setBaseUnit(b.value)}
                  className={`rounded-md px-3 py-1.5 text-sm ${baseUnit === b.value ? "bg-white font-semibold text-neutral-900 shadow-sm" : "font-medium text-neutral-500"}`}
                >
                  1 {b.label}
                </button>
              ))}
            </div>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-neutral-700">Carne / item base (opcional)</span>
            <select value={baseRaw} onChange={(e) => setBaseRaw(e.target.value)} className={`${field} w-full`}>
              <option value="">Nenhum</option>
              {rawMaterials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <h3 className="mb-2 mt-5 text-sm font-semibold text-neutral-800">Quanto usar para {baseLabel(baseUnit)}{baseRaw ? ` de ${rawMaterials.find((m) => m.id === baseRaw)?.name ?? "item base"}` : ""}</h3>
        <div className="space-y-2">
          {lines.map((l) => {
            const sub = l.source.startsWith("s:") ? subById.get(l.source.slice(2)) : undefined;
            const ref = sub && baseUnit === "kg" ? referenceProportion(sub.lines, baseRaw || null) : null;
            return (
              <div key={l.key} className="rounded-lg border border-neutral-200 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select value={l.source} onChange={(e) => setLine(l.key, { source: e.target.value })} aria-label="Marinada ou ingrediente" className={`${field} min-w-0 flex-1`}>
                    <option value="">Escolha a marinada ou o ingrediente…</option>
                    <optgroup label="Marinadas e subprodutos">
                      {subproducts.map((s) => (
                        <option key={s.id} value={`s:${s.id}`}>
                          {s.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Matérias-primas">
                      {rawMaterials.map((m) => (
                        <option key={m.id} value={`r:${m.id}`}>
                          {m.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <input
                    value={l.quantity}
                    onChange={(e) => setLine(l.key, { quantity: e.target.value })}
                    inputMode="decimal"
                    placeholder="Qtd."
                    aria-label="Quantidade"
                    className={`${field} w-24 text-right`}
                  />
                  <select value={l.unit} onChange={(e) => setLine(l.key, { unit: e.target.value })} aria-label="Unidade" className={`${field} w-20`}>
                    {LINE_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setLines((cur) => (cur.length > 1 ? cur.filter((x) => x.key !== l.key) : [{ ...l, source: "", quantity: "" }]))}
                    aria-label="Remover linha"
                    className="rounded-lg p-1.5 text-neutral-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                {ref && (
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                    Na ficha desta marinada: {fmt(ref.baseKg)} kg de carne rendem {fmt(ref.marinadeKg)} kg de marinada, ou seja,{" "}
                    <strong className="text-neutral-700">{fmt(ref.perKg)} kg por kg</strong>.
                    <button
                      type="button"
                      onClick={() => setLine(l.key, { quantity: String(ref.perKg).replace(".", ","), unit: "kg" })}
                      className="rounded-md border border-orange-300 bg-orange-50 px-2 py-0.5 font-medium text-orange-700 hover:bg-orange-100"
                    >
                      Usar esse valor
                    </button>
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            setLines((cur) => [...cur, { key: seq, source: "", quantity: "", unit: "kg" }]);
            setSeq(seq + 1);
          }}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
        >
          <Plus className="h-4 w-4" />
          Adicionar linha
        </button>

        <label className="mt-4 block text-sm">
          <span className="mb-1 block font-medium text-neutral-700">Observações (opcional)</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} className={`${field} w-full`} placeholder="Ex.: marinar por 12 horas na câmara" />
        </label>

        {error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
            Cancelar
          </button>
          <button type="submit" disabled={pending} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
            {pending ? "Salvando…" : "Salvar formulação"}
          </button>
        </div>
      </form>
    </div>
  );
}
