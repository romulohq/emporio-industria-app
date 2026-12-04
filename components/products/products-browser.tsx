"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ProductTable, parseCost } from "@/components/products/product-table";
import { FilterBar, FilterSelect, SearchField, normalize } from "@/components/ui/filter-bar";
import { saveProductListEdits } from "@/app/(app)/produtos/actions";
import { effectiveFactoryId, factoryLabel } from "@/lib/format/factory";
import type { Product, ProductionUnit, Sector } from "@/lib/types/database.types";

const STATUS = [
  { value: "active", label: "Ativos" },
  { value: "inactive", label: "Inativos" },
];

const costText = (p: Product) => (p.cost_price === null || p.cost_price === undefined ? "" : String(p.cost_price));

/**
 * The product list with a search box and filters. Cost price and factory are edited in the list itself
 * and saved together with one button (the factory is only a registry note: it does not change the sector).
 */
export function ProductsBrowser({
  products,
  sectors,
  units,
}: {
  products: Product[];
  sectors: Sector[];
  units: ProductionUnit[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [sector, setSector] = useState("");
  const [status, setStatus] = useState("");
  const [factoryFilter, setFactoryFilter] = useState("");

  const sectorsById = useMemo(() => Object.fromEntries(sectors.map((s) => [s.id, s])), [sectors]);
  const factoryOptions = useMemo(() => units.map((u) => ({ value: u.id, label: factoryLabel(u) })), [units]);

  // valores digitados (ficam guardados mesmo se a lista for filtrada) e valores já salvos
  const [saved, setSaved] = useState<Record<string, string>>(() => Object.fromEntries(products.map((p) => [p.id, costText(p)])));
  const [costs, setCosts] = useState<Record<string, string>>(saved);
  const [savedFactories, setSavedFactories] = useState<Record<string, string>>(() =>
    Object.fromEntries(products.map((p) => [p.id, effectiveFactoryId(p.factory_unit_id, sectorsById[p.sector_id]?.unit_id)]))
  );
  const [factories, setFactories] = useState<Record<string, string>>(savedFactories);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  // o que mudou, por produto (só os campos alterados e válidos)
  const edits = useMemo(() => {
    const out = new Map<string, { product_id: string; cost_price?: number | null; factory_unit_id?: string }>();
    for (const [id, text] of Object.entries(costs)) {
      const parsed = parseCost(text);
      if (parsed === "invalid" || text.trim() === (saved[id] ?? "").trim()) continue;
      out.set(id, { ...(out.get(id) ?? { product_id: id }), cost_price: parsed });
    }
    for (const [id, factory] of Object.entries(factories)) {
      if (factory === "" || factory === (savedFactories[id] ?? "")) continue;
      out.set(id, { ...(out.get(id) ?? { product_id: id }), factory_unit_id: factory });
    }
    return [...out.values()];
  }, [costs, saved, factories, savedFactories]);
  const invalidCount = useMemo(() => Object.values(costs).filter((t) => parseCost(t) === "invalid").length, [costs]);

  function changeCost(productId: string, value: string) {
    setCosts((prev) => ({ ...prev, [productId]: value }));
    setMessage(null);
  }
  function changeFactory(productId: string, unitId: string) {
    setFactories((prev) => ({ ...prev, [productId]: unitId }));
    setMessage(null);
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    const sent = edits;
    try {
      const result = await saveProductListEdits(sent);
      if (result.error) {
        setMessage({ kind: "error", text: result.error });
        return;
      }
      setSaved((prev) => ({
        ...prev,
        ...Object.fromEntries(sent.filter((e) => "cost_price" in e).map((e) => [e.product_id, costs[e.product_id]])),
      }));
      setSavedFactories((prev) => ({
        ...prev,
        ...Object.fromEntries(sent.filter((e) => e.factory_unit_id).map((e) => [e.product_id, e.factory_unit_id as string])),
      }));
      setMessage({ kind: "ok", text: `Alterações salvas — ${sent.length} ${sent.length === 1 ? "produto" : "produtos"}.` });
      router.refresh();
    } catch {
      setMessage({ kind: "error", text: "Sem conexão: nada foi salvo. Tente de novo." });
    } finally {
      setSaving(false);
    }
  }

  const sectorOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) counts.set(p.sector_id, (counts.get(p.sector_id) ?? 0) + 1);
    return sectors
      .filter((s) => counts.has(s.id))
      .map((s) => ({ value: s.id, label: `${s.name} (${counts.get(s.id)})` }));
  }, [products, sectors]);

  const visible = useMemo(() => {
    const q = normalize(query);
    return products.filter((p) => {
      if (sector && p.sector_id !== sector) return false;
      if (factoryFilter && (factories[p.id] ?? "") !== factoryFilter) return false;
      if (status === "active" && !p.active) return false;
      if (status === "inactive" && p.active) return false;
      if (q && !normalize(`${p.name} ${p.sku ?? ""}`).includes(q)) return false;
      return true;
    });
  }, [products, query, sector, status, factoryFilter, factories]);

  return (
    <div className="space-y-4">
      <FilterBar>
        <SearchField value={query} onChange={setQuery} placeholder="Buscar produto" />
        <FilterSelect value={factoryFilter} onChange={setFactoryFilter} label="Fábrica" options={factoryOptions} />
        <FilterSelect value={sector} onChange={setSector} label="Setor" options={sectorOptions} />
        <FilterSelect value={status} onChange={setStatus} label="Situação" options={STATUS} />
        <span className="ml-auto text-xs text-neutral-500">
          {visible.length} {visible.length === 1 ? "produto" : "produtos"}
        </span>
        <button
          type="button"
          onClick={save}
          disabled={saving || edits.length === 0 || invalidCount > 0}
          className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-orange-700 disabled:opacity-50"
        >
          {saving ? "Salvando..." : `Salvar alterações${edits.length ? ` (${edits.length})` : ""}`}
        </button>
      </FilterBar>

      {invalidCount > 0 && (
        <p className="text-sm text-red-600">
          Há {invalidCount} {invalidCount === 1 ? "preço inválido" : "preços inválidos"} (marcados em vermelho): use zero ou um valor maior.
        </p>
      )}
      {message && (
        <p className={`text-sm ${message.kind === "ok" ? "text-green-700" : "text-red-600"}`}>{message.text}</p>
      )}

      {visible.length === 0 ? (
        <p className="text-sm text-neutral-500">Nenhum produto encontrado.</p>
      ) : (
        <ProductTable
          products={visible}
          sectorsById={sectorsById}
          factoryOptions={factoryOptions}
          factories={factories}
          savedFactories={savedFactories}
          onFactoryChange={changeFactory}
          costs={costs}
          savedCosts={saved}
          onCostChange={changeCost}
        />
      )}
    </div>
  );
}
