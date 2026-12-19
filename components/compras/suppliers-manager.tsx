"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { deleteSupplier, saveSupplier } from "@/app/(app)/compras/materias-primas/fornecedores/actions";
import { groupMaterials } from "@/lib/compras/stock-materials";

export type SupplierRow = { id: string; name: string; contact: string; phone: string; notes: string; active: boolean; defaultLeadDays: number | null; materialIds: string[] };
export type MaterialOption = { id: string; name: string; groupName: string; position: number };

type Draft = { id: string | null; name: string; contact: string; phone: string; notes: string; active: boolean; defaultLeadDays: number | null; materialIds: Set<string> };

const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const emptyDraft = (): Draft => ({ id: null, name: "", contact: "", phone: "", notes: "", active: true, defaultLeadDays: null, materialIds: new Set() });
const MAX_CHIPS = 4;

/** Cadastro dos fornecedores de matérias-primas: contato, telefone e os itens da lista que cada um fornece. */
export function SuppliersManager({ suppliers, materials }: { suppliers: SupplierRow[]; materials: MaterialOption[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [materialQuery, setMaterialQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const nameOf = useMemo(() => new Map(materials.map((m) => [m.id, m.name])), [materials]);
  const needle = fold(query.trim());
  const visible = suppliers.filter((s) => {
    if (!showInactive && !s.active) return false;
    if (!needle) return true;
    const items = s.materialIds.map((id) => nameOf.get(id) ?? "").join(" ");
    return fold(`${s.name} ${s.contact} ${s.phone} ${items}`).includes(needle);
  });
  const inactiveCount = suppliers.filter((s) => !s.active).length;

  const materialGroups = useMemo(() => {
    const n = fold(materialQuery.trim());
    return groupMaterials(n ? materials.filter((m) => fold(m.name).includes(n)) : materials);
  }, [materials, materialQuery]);

  function edit(s: SupplierRow | null) {
    setError(null);
    setMaterialQuery("");
    setDraft(s ? { ...s, materialIds: new Set(s.materialIds) } : emptyDraft());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function toggleMaterial(id: string) {
    setDraft((d) => {
      if (!d) return d;
      const next = new Set(d.materialIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { ...d, materialIds: next };
    });
  }

  function save() {
    if (!draft) return;
    setError(null);
    startTransition(async () => {
      const result = await saveSupplier({
        id: draft.id,
        name: draft.name,
        contact: draft.contact,
        phone: draft.phone,
        notes: draft.notes,
        active: draft.active,
        default_lead_days: draft.defaultLeadDays,
        material_ids: [...draft.materialIds],
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setDraft(null);
      router.refresh();
    });
  }

  function remove() {
    if (!draft?.id) return;
    if (!window.confirm(`Apagar o fornecedor ${draft.name}? Os itens da lista continuam; só o vínculo some.`)) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteSupplier(draft.id as string);
      if (result.error) {
        setError(result.error);
        return;
      }
      setDraft(null);
      router.refresh();
    });
  }

  const field = "w-full rounded-md border border-neutral-300 px-2.5 py-1.5 text-base focus:border-orange-500 focus:outline-none sm:text-sm";

  return (
    <div className="space-y-3">
      {draft && (
        <section className="space-y-3 rounded-lg border border-orange-200 bg-orange-50/30 p-4">
          <h2 className="text-sm font-semibold text-neutral-900">{draft.id ? "Editar fornecedor" : "Novo fornecedor"}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1 text-xs font-medium text-neutral-600">
              Fornecedor
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={field} maxLength={120} autoFocus />
            </label>
            <label className="space-y-1 text-xs font-medium text-neutral-600">
              Contato
              <input value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} className={field} maxLength={80} />
            </label>
            <label className="space-y-1 text-xs font-medium text-neutral-600">
              Telefone
              <input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} className={field} maxLength={40} inputMode="tel" />
            </label>
            <label
              className="space-y-1 text-xs font-medium text-neutral-600"
              title="Ao escolher este fornecedor para um item no Relatório de compras, o prazo do item já vem com esse valor (dá para mudar item a item)."
            >
              Prazo padrão de entrega
              <select
                value={draft.defaultLeadDays ?? ""}
                onChange={(e) => setDraft({ ...draft, defaultLeadDays: e.target.value ? Number(e.target.value) : null })}
                className={field}
              >
                <option value="">Sem padrão</option>
                {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    {d} {d === 1 ? "dia" : "dias"}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-end gap-2 pb-1.5 text-sm text-neutral-700">
              <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} className="h-4 w-4 accent-orange-600" />
              Fornecedor ativo
            </label>
          </div>
          <label className="block space-y-1 text-xs font-medium text-neutral-600">
            Observações
            <input value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} className={field} maxLength={500} />
          </label>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Itens que fornece ({draft.materialIds.size})
              </h3>
              <span className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-neutral-400" />
                <input
                  value={materialQuery}
                  onChange={(e) => setMaterialQuery(e.target.value)}
                  placeholder="Pesquisar item"
                  aria-label="Pesquisar item"
                  className="w-56 rounded-md border border-neutral-300 bg-white py-1 pl-7 pr-2 text-base focus:border-orange-500 focus:outline-none sm:text-sm"
                />
              </span>
            </div>
            <div className="max-h-72 space-y-3 overflow-y-auto rounded-md border border-neutral-200 bg-white p-3">
              {materialGroups.map((g) => (
                <div key={g.groupName}>
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-neutral-400">{g.groupName}</p>
                  <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                    {g.rows.map((m) => (
                      <label key={m.id} className="flex items-center gap-2 text-sm text-neutral-700">
                        <input type="checkbox" checked={draft.materialIds.has(m.id)} onChange={() => toggleMaterial(m.id)} className="h-4 w-4 accent-orange-600" />
                        {m.name}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              {materialGroups.length === 0 && <p className="text-sm text-neutral-500">Nenhum item encontrado.</p>}
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              {draft.id && (
                <button type="button" onClick={remove} disabled={pending} className="inline-flex items-center gap-1.5 text-sm font-medium text-red-600 hover:underline disabled:opacity-50">
                  <Trash2 className="h-4 w-4" />
                  Apagar fornecedor
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setDraft(null)} disabled={pending} className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
                Cancelar
              </button>
              <button type="button" onClick={save} disabled={pending} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
                {pending ? "Salvando..." : "Salvar fornecedor"}
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-4 w-4 text-neutral-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pesquisar fornecedor, contato ou item"
              aria-label="Pesquisar fornecedor"
              className="w-72 rounded-md border border-neutral-300 bg-white py-1.5 pl-8 pr-7 text-base focus:border-orange-500 focus:outline-none sm:text-sm"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Limpar a pesquisa" className="absolute right-1.5 rounded p-0.5 text-neutral-400 hover:text-neutral-700">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </span>
          {inactiveCount > 0 && (
            <label className="flex items-center gap-2 text-sm text-neutral-600">
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="h-4 w-4 accent-orange-600" />
              Mostrar inativos ({inactiveCount})
            </label>
          )}
        </div>
        <button type="button" onClick={() => edit(null)} className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-orange-700">
          <Plus className="h-4 w-4" />
          Novo fornecedor
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-2">Fornecedor</th>
              <th className="px-3 py-2">Contato</th>
              <th className="px-3 py-2">Telefone</th>
              <th className="px-3 py-2">Prazo padrão</th>
              <th className="px-3 py-2">Itens que fornece</th>
              <th className="w-12 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {visible.map((s) => {
              const names = s.materialIds.map((id) => nameOf.get(id)).filter((n): n is string => Boolean(n)).sort((a, b) => a.localeCompare(b, "pt-BR"));
              return (
                <tr key={s.id} className="border-t border-neutral-100 align-top">
                  <td className="px-4 py-2 font-medium text-neutral-800">
                    {s.name}
                    {!s.active && <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] font-normal text-neutral-500">inativo</span>}
                  </td>
                  <td className="px-3 py-2 text-neutral-600">{s.contact || "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums text-neutral-600">{s.phone || "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums text-neutral-600">{s.defaultLeadDays ? `${s.defaultLeadDays} ${s.defaultLeadDays === 1 ? "dia" : "dias"}` : "—"}</td>
                  <td className="px-3 py-2">
                    {names.length === 0 ? (
                      <span className="text-neutral-300">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {names.slice(0, MAX_CHIPS).map((n) => (
                          <span key={n} className="rounded-full bg-orange-50 px-2 py-0.5 text-xs text-orange-800">
                            {n}
                          </span>
                        ))}
                        {names.length > MAX_CHIPS && (
                          <span title={names.slice(MAX_CHIPS).join(", ")} className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">
                            +{names.length - MAX_CHIPS}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button type="button" onClick={() => edit(s)} aria-label={`Editar ${s.name}`} className="rounded p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-orange-600">
                      <Pencil className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-sm text-neutral-500">
                  Nenhum fornecedor encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
