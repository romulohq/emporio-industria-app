"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { addProductToStores } from "@/app/(app)/admin/lojas/[id]/estoque-minimo/actions";

export type AddableProduct = { id: string; name: string; unit: string; sectorName: string };
export type OtherStore = { id: string; name: string; /** produtos (dos que dá para adicionar) que esta loja já tem */ hasProductIds: string[] };

const field =
  "rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-base focus:border-orange-600 focus:outline-none focus:ring-1 focus:ring-orange-600 sm:text-sm";
const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Acrescenta um produto cadastrado na plataforma ao relato de estoque desta loja, com o estoque mínimo. Ao confirmar, pergunta se
 * o produto deve entrar também nas outras lojas da mesma marca e do mesmo link, com o mesmo mínimo ou com um mínimo para cada uma.
 */
export function AddStoreProduct({
  storeId,
  storeName,
  brandLabel,
  products,
  others,
}: {
  storeId: string;
  storeName: string;
  brandLabel: string;
  products: AddableProduct[];
  others: OtherStore[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [productId, setProductId] = useState("");
  const [minText, setMinText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // passo 2: escolher as outras lojas
  const [step, setStep] = useState<"form" | "others">("form");
  const [picked, setPicked] = useState<Record<string, { on: boolean; min: string }>>({});

  const product = products.find((p) => p.id === productId) ?? null;
  const needle = fold(query.trim());
  const filtered = useMemo(
    () => products.filter((p) => !needle || fold(`${p.name} ${p.sectorName}`).includes(needle) || p.id === productId),
    [products, needle, productId]
  );
  const groups = useMemo(() => {
    const map = new Map<string, AddableProduct[]>();
    for (const p of filtered) map.set(p.sectorName, [...(map.get(p.sectorName) ?? []), p]);
    return [...map.entries()];
  }, [filtered]);

  const min = minText.trim() === "" ? null : Number(minText.replace(",", "."));
  const minValid = min !== null && Number.isFinite(min) && min >= 0;
  const candidates = product ? others.filter((o) => !o.hasProductIds.includes(product.id)) : [];
  const alreadyHave = product ? others.filter((o) => o.hasProductIds.includes(product.id)) : [];

  function reset() {
    setStep("form");
    setProductId("");
    setMinText("");
    setQuery("");
    setPicked({});
  }

  function submit(entries: { store_id: string; min_quantity: number }[]) {
    if (!product) return;
    setError(null);
    startTransition(async () => {
      const result = await addProductToStores({ store_id: storeId, product_id: product.id, entries });
      if (result.error) {
        setError(result.error);
        return;
      }
      const n = result.added ?? 0;
      setNotice(
        n <= 1 ? `“${product.name}” adicionado a ${storeName}.` : `“${product.name}” adicionado a ${storeName} e a mais ${n - 1} loja${n - 1 > 1 ? "s" : ""}.`
      );
      reset();
      router.refresh();
    });
  }

  function onAdd(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    if (!product) return setError("Escolha um produto da lista.");
    if (!minValid) return setError("Informe o estoque mínimo (0 ou mais).");
    if (candidates.length === 0) return submit([{ store_id: storeId, min_quantity: min as number }]);
    // pergunta se repete nas outras lojas: tudo marcado e com o mesmo mínimo, para repetir com um clique
    setPicked(Object.fromEntries(candidates.map((c) => [c.id, { on: true, min: String(min).replace(".", ",") }])));
    setStep("others");
  }

  function confirmOthers() {
    const entries = [{ store_id: storeId, min_quantity: min as number }];
    for (const c of candidates) {
      const p = picked[c.id];
      if (!p?.on) continue;
      const value = Number(p.min.replace(",", "."));
      if (!Number.isFinite(value) || value < 0) return setError(`Informe um estoque mínimo válido para ${c.name}.`);
      entries.push({ store_id: c.id, min_quantity: value });
    }
    submit(entries);
  }

  const marked = candidates.filter((c) => picked[c.id]?.on).length;

  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-neutral-900">Adicionar produto ao relato desta loja</h2>
      <p className="mt-0.5 text-xs text-neutral-500">
        Só entram produtos já cadastrados na plataforma. O produto passa a aparecer no link de relato de estoque de {storeName}, com o estoque
        mínimo que você definir.
      </p>

      {products.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-500">Todos os produtos cadastrados já estão no relato desta loja.</p>
      ) : (
        <form onSubmit={onAdd} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block text-xs font-medium text-neutral-600">
            Buscar
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome do produto" className={`${field} mt-1 block w-48`} />
          </label>
          <label className="block min-w-64 flex-1 text-xs font-medium text-neutral-600">
            Produto
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className={`${field} mt-1 block w-full`}>
              <option value="">Escolha o produto…</option>
              {groups.map(([sector, list]) => (
                <optgroup key={sector} label={sector}>
                  {list.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.unit})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-neutral-600">
            Estoque mínimo{product ? ` (${product.unit})` : ""}
            <input
              value={minText}
              onChange={(e) => setMinText(e.target.value)}
              inputMode="decimal"
              placeholder="0"
              className={`${field} mt-1 block w-28 text-right`}
            />
          </label>
          <button type="submit" disabled={pending} className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
            <Plus className="h-4 w-4" />
            Adicionar produto
          </button>
        </form>
      )}

      {error && step === "form" && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {notice && <p className="mt-2 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}

      {step === "others" && product && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="my-8 w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-1 flex items-start justify-between gap-3">
              <h3 className="text-base font-bold text-neutral-900">Repetir “{product.name}” nas outras lojas?</h3>
              <button type="button" onClick={() => setStep("form")} aria-label="Voltar" className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-neutral-600">
              O produto vai para {storeName} com mínimo {String(min).replace(".", ",")} {product.unit}. Estas são as outras lojas do <strong>{brandLabel}</strong> que usam o
              mesmo link de relato. Deixe marcadas as que devem receber o produto e ajuste o mínimo de cada uma, se for diferente.
            </p>

            <div className="mt-3 flex items-center gap-3 text-xs">
              <button type="button" className="font-medium text-orange-700 hover:underline" onClick={() => setPicked((cur) => Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, { ...v, on: true }])))}>
                Marcar todas
              </button>
              <button type="button" className="font-medium text-neutral-500 hover:underline" onClick={() => setPicked((cur) => Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, { ...v, on: false }])))}>
                Desmarcar todas
              </button>
              <button
                type="button"
                className="ml-auto font-medium text-neutral-600 hover:underline"
                onClick={() => setPicked((cur) => Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, { ...v, min: String(min).replace(".", ",") }])))}
              >
                Mesmo mínimo em todas
              </button>
            </div>

            <ul className="mt-2 divide-y divide-neutral-100 rounded-lg border border-neutral-200">
              {candidates.map((c) => {
                const p = picked[c.id] ?? { on: false, min: "" };
                return (
                  <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                    <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-neutral-800">
                      <input
                        type="checkbox"
                        checked={p.on}
                        onChange={(e) => setPicked((cur) => ({ ...cur, [c.id]: { ...p, on: e.target.checked } }))}
                        className="h-4 w-4 accent-orange-600"
                      />
                      <span className="truncate">{c.name}</span>
                    </label>
                    <input
                      value={p.min}
                      onChange={(e) => setPicked((cur) => ({ ...cur, [c.id]: { ...p, min: e.target.value } }))}
                      disabled={!p.on}
                      inputMode="decimal"
                      aria-label={`Estoque mínimo em ${c.name}`}
                      className={`${field} w-24 text-right disabled:opacity-40`}
                    />
                    <span className="w-8 text-xs text-neutral-400">{product.unit}</span>
                  </li>
                );
              })}
            </ul>
            {alreadyHave.length > 0 && (
              <p className="mt-2 text-xs text-neutral-400">
                Já têm este produto (não mudam): {alreadyHave.map((o) => o.name).join(", ")}.
              </p>
            )}

            {error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => submit([{ store_id: storeId, min_quantity: min as number }])}
                className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
              >
                Só nesta loja
              </button>
              <button
                type="button"
                disabled={pending || marked === 0}
                onClick={confirmOthers}
                className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
              >
                {pending ? "Salvando…" : `Adicionar também em ${marked} loja${marked === 1 ? "" : "s"}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
