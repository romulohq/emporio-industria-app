import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { Product, Sector } from "@/lib/types/database.types";

/** Preço digitado é válido quando está vazio (sem custo) ou é um número maior ou igual a zero. */
export function parseCost(text: string): number | null | "invalid" {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : "invalid";
}

export function ProductTable({
  products,
  sectorsById,
  factoryOptions,
  factories,
  savedFactories,
  onFactoryChange,
  costs,
  savedCosts,
  onCostChange,
}: {
  products: Product[];
  sectorsById: Record<string, Sector>;
  /** fábricas para escolher (Osório, Rui Barbosa) */
  factoryOptions: { value: string; label: string }[];
  /** fábrica escolhida por produto (id da unidade) e a já salva, para marcar o que foi alterado */
  factories: Record<string, string>;
  savedFactories: Record<string, string>;
  onFactoryChange: (productId: string, unitId: string) => void;
  /** preço de custo digitado por produto (texto do campo) */
  costs: Record<string, string>;
  /** preço já salvo por produto, para marcar o que foi alterado */
  savedCosts: Record<string, string>;
  onCostChange: (productId: string, value: string) => void;
}) {
  if (products.length === 0) {
    return <p className="text-sm text-neutral-500">Nenhum produto cadastrado ainda.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
          <tr>
            <th className="px-4 py-2">Produto</th>
            <th className="px-4 py-2">Fábrica</th>
            <th className="px-4 py-2">Setor</th>
            <th className="px-4 py-2">Medida</th>
            <th className="px-4 py-2">Preço de custo</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody>
          {products.map((product) => {
            const text = costs[product.id] ?? "";
            const invalid = parseCost(text) === "invalid";
            const changed = text.trim() !== (savedCosts[product.id] ?? "").trim();
            const factory = factories[product.id] ?? "";
            const factoryChanged = factory !== (savedFactories[product.id] ?? "");
            return (
              <tr key={product.id} className="border-t border-neutral-100">
                <td className="px-4 py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-neutral-900">{product.name}</span>
                    {!product.active && <Badge tone="neutral">Inativo</Badge>}
                  </div>
                  {product.sku && <div className="text-xs text-neutral-500">Cód. {product.sku}</div>}
                </td>
                <td className="px-4 py-1.5">
                  <select
                    value={factory}
                    onChange={(e) => onFactoryChange(product.id, e.target.value)}
                    aria-label={`Fábrica de ${product.name}`}
                    className={`rounded-md border px-2 py-1 text-base text-neutral-800 focus:outline-none sm:text-sm ${
                      factoryChanged
                        ? "border-orange-300 bg-orange-50/40 focus:border-orange-500"
                        : "border-neutral-300 bg-white focus:border-orange-500"
                    }`}
                  >
                    {factory === "" && (
                      <option value="" disabled>
                        —
                      </option>
                    )}
                    {factoryOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-1.5">{sectorsById[product.sector_id]?.name ?? "—"}</td>
                <td className="px-4 py-1.5">{product.unit}</td>
                <td className="px-4 py-1.5">
                  <label className="flex items-center gap-1.5">
                    <span className="text-xs text-neutral-400">R$</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      value={text}
                      onChange={(e) => onCostChange(product.id, e.target.value)}
                      placeholder="0,00"
                      aria-label={`Preço de custo de ${product.name}`}
                      aria-invalid={invalid}
                      className={`w-28 rounded-md border px-2 py-1 text-right text-base tabular-nums placeholder:text-neutral-300 focus:outline-none sm:text-sm ${
                        invalid
                          ? "border-red-400 bg-red-50 focus:border-red-500"
                          : changed
                            ? "border-orange-300 bg-orange-50/40 focus:border-orange-500"
                            : "border-neutral-300 focus:border-orange-500"
                      }`}
                    />
                    <span className="whitespace-nowrap text-xs text-neutral-400">/ {product.unit}</span>
                  </label>
                </td>
                <td className="px-4 py-1.5 text-right">
                  <Link href={`/produtos/${product.id}`} className="text-amber-700 hover:underline">
                    Editar
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
