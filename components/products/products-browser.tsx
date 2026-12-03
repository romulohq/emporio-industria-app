"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ProductTable, parseCost } from "@/components/products/product-table";
import { FilterBar, FilterSelect, SearchField, normalize } from "@/components/ui/filter-bar";
import { saveProductCosts } from "@/app/(app)/produtos/actions";
import type { Product, ProductionUnit, Sector } from "@/lib/types/database.types";

const STATUS = [
  { value: "active", label: "Ativos" },
  { value: "inactive", label: "Inativos" },
];

/** Nome da fábrica como a equipe fala (o cadastro da unidade pode ter outro nome). */
const FACTORY_LABELS: Record<string, string> = {
  "osorio-de-paiva": "Fábrica Osório",
  "rui-barbosa": "Fábrica Rui Barbosa",
};

const costText = (p: Product) => (p.cost_price === null || p.cost_price === undefined ? "" : String(p.cost_price));

/** The product list with a search box and filters; the cost price is typed in the list and saved with one button. */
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
  const [factory, setFactory] = useState("");

  // preços digitados (ficam guardados mesmo se a lista for filtrada) e preços já salvos
  const [saved, setSaved] = useState<Record<string, string>>(() => Object.fromEntries(products.map((p) => [p.id, costText(p)])));
  const [costs, setCosts] = useState<Record<string, string>>(saved);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const changed = useMemo(
    () =>
      Object.entries(costs).filter(
        ([id, text]) => text.trim() !== (saved[id] ?? "").trim() && parseCost(text) !== "invalid"
      ),
    [costs, saved]
  );
  const invalidCount = useMemo(() => Object.values(costs).filter((t) => parseCost(t) === "invalid").length, [costs]);

  function changeCost(productId: string, value: string) {
    setCosts((prev) => ({ ...prev, [productId]: value }));
    setMessage(null);
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    const entries = changed.map(([product_id, text]) => ({ product_id, cost_price: parseCost(text) as number | null }));
    try {
      const result = await saveProductCosts(entries);
      if (result.error) {
        setMessage({ kind: "error", text: result.error });
        return;
      }
      setSaved((prev) => ({ ...prev, ...Object.fromEntries(changed) }));
      setMessage({ kind: "ok", text: `Preços de custo salvos — ${entries.length} ${entries.length === 1 ? "produto" : "produtos"}.` });
      router.refresh();
    } catch {
      setMessage({ kind: "error", text: "Sem conexão: os preços não foram salvos. Tente de novo." });
    } finally {
      setSaving(false);
    }
  }

  // fábrica de cada produto = a unidade do setor dele
  const factoryOptions = useMemo(
    () => units.map((u) => ({ value: u.id, label: FACTORY_LABELS[u.slug] ?? u.name })),
    [units]
  );
  const factoryBySector = useMemo(() => {
    const label = Object.fromEntries(factoryOptions.map((o) => [o.value, o.label]));
    return Object.fromEntries(sectors.map((s) => [s.id, s.unit_id ? (label[s.unit_id] ?? "—") : "—"]));
  }, [sectors, factoryOptions]);

  const sectorsById = useMemo(() => Object.fromEntries(sectors.map((s) => [s.id, s])), [sectors]);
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
      if (factory && sectorsById[p.sector_id]?.unit_id !== factory) return false;
      if (status === "active" && !p.active) return false;
      if (status === "inactive" && p.active) return false;
      if (q && !normalize(`${p.name} ${p.sku ?? ""}`).includes(q)) return false;
      return true;
    });
  }, [products, query, sector, status, factory, sectorsById]);

  return (
    <div className="space-y-4">
      <FilterBar>
        <SearchField value={query} onChange={setQuery} placeholder="Buscar produto" />
        <FilterSelect value={factory} onChange={setFactory} label="Fábrica" options={factoryOptions} />
        <FilterSelect value={sector} onChange={setSector} label="Setor" options={sectorOptions} />
        <FilterSelect value={status} onChange={setStatus} label="Situação" options={STATUS} />
        <span className="ml-auto text-xs text-neutral-500">
          {visible.length} {visible.length === 1 ? "produto" : "produtos"}
        </span>
        <button
          type="button"
          onClick={save}
          disabled={saving || changed.length === 0 || invalidCount > 0}
          className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-orange-700 disabled:opacity-50"
        >
          {saving ? "Salvando..." : `Salvar preços de custo${changed.length ? ` (${changed.length})` : ""}`}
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
          factoryBySector={factoryBySector}
          costs={costs}
          savedCosts={saved}
          onCostChange={changeCost}
        />
      )}
    </div>
  );
}
