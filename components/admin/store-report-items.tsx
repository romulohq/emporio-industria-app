"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { saveStoreReportItems } from "@/app/(app)/admin/lojas/[id]/itens-do-relato/actions";

export type ReportItemProduct = { id: string; name: string; unit: string; sectorName: string; inReport: boolean; min: number };
export type ReportItemStore = { id: string; name: string };

const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);

/**
 * Define quais produtos a loja informa no link de relato de estoque (ex.: o Empório Café não precisa relatar pão).
 * Dá para marcar/limpar um setor inteiro e repetir a mesma seleção nas outras lojas da mesma marca e do mesmo link.
 */
export function StoreReportItems({
  storeId,
  storeName,
  unitName,
  items,
  others,
}: {
  storeId: string;
  storeName: string;
  unitName: string;
  items: ReportItemProduct[];
  others: ReportItemStore[];
}) {
  const router = useRouter();
  const initial = useMemo(() => new Set(items.filter((i) => i.inReport).map((i) => i.id)), [items]);
  const [picked, setPicked] = useState<Set<string>>(initial);
  const [query, setQuery] = useState("");
  const [alsoIn, setAlsoIn] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const needle = fold(query.trim());
  const sectors = useMemo(() => {
    const map = new Map<string, ReportItemProduct[]>();
    for (const i of items) map.set(i.sectorName, [...(map.get(i.sectorName) ?? []), i]);
    return [...map.entries()];
  }, [items]);

  const removing = items.filter((i) => i.inReport && !picked.has(i.id));
  const removingWithMin = removing.filter((i) => i.min > 0);
  const adding = items.filter((i) => !i.inReport && picked.has(i.id));
  const changed = removing.length > 0 || adding.length > 0 || alsoIn.size > 0;

  function setMany(ids: string[], on: boolean) {
    setPicked((cur) => {
      const next = new Set(cur);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
    setMessage(null);
  }

  function save() {
    if (removingWithMin.length > 0) {
      const ok = window.confirm(
        `${removingWithMin.length} ${removingWithMin.length === 1 ? "produto que será retirado tem" : "produtos que serão retirados têm"} estoque mínimo maior que 0 nesta loja ` +
          `e ${removingWithMin.length === 1 ? "deixa" : "deixam"} de gerar pedido para ela. Continuar?`
      );
      if (!ok) return;
    }
    setMessage(null);
    startTransition(async () => {
      const result = await saveStoreReportItems({ store_id: storeId, product_ids: [...picked], apply_to: [...alsoIn] });
      if (result.error) {
        setMessage({ kind: "error", text: result.error });
        return;
      }
      setAlsoIn(new Set());
      setMessage({
        kind: "ok",
        text: `Salvo${(result.stores ?? 1) > 1 ? ` em ${result.stores} lojas` : ""}: ${result.added ?? 0} ${result.added === 1 ? "item entrou" : "itens entraram"} e ${result.removed ?? 0} ${result.removed === 1 ? "saiu" : "saíram"} do relato.`,
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">Itens do relato — {storeName}</h1>
        <p className="text-sm text-neutral-500">
          Marque os produtos que esta loja informa no link de relato de estoque. O que ficar desmarcado não aparece para a loja e não entra nos pedidos automáticos
          dela. Produtos de {unitName}.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pesquisar produto"
            className="w-56 rounded-lg border border-neutral-300 py-1.5 pl-8 pr-2 text-base focus:border-orange-500 focus:outline-none sm:text-sm"
          />
        </label>
        <span className="text-sm text-neutral-500">
          {picked.size} de {items.length} no relato
        </span>
      </div>

      {sectors.map(([sectorName, list]) => {
        const shown = list.filter((i) => !needle || fold(i.name).includes(needle));
        if (shown.length === 0) return null;
        const onCount = list.filter((i) => picked.has(i.id)).length;
        return (
          <div key={sectorName} className="rounded-lg border border-neutral-200 bg-white">
            <div className="flex flex-wrap items-center gap-3 border-b border-neutral-100 px-4 py-2.5">
              <span className="font-semibold text-neutral-900">{sectorName}</span>
              <span className="text-xs text-neutral-400">
                {onCount} de {list.length}
              </span>
              <span className="ml-auto flex gap-3 text-xs">
                <button type="button" onClick={() => setMany(shown.map((i) => i.id), true)} className="font-medium text-orange-700 hover:text-orange-800">
                  Marcar {needle ? "os encontrados" : "todos"}
                </button>
                <button type="button" onClick={() => setMany(shown.map((i) => i.id), false)} className="font-medium text-neutral-500 hover:text-neutral-800">
                  Limpar {needle ? "os encontrados" : "setor"}
                </button>
              </span>
            </div>
            <div className="divide-y divide-neutral-100">
              {shown.map((i) => (
                <label key={i.id} className="flex cursor-pointer items-center gap-3 px-4 py-2 hover:bg-neutral-50">
                  <input
                    type="checkbox"
                    checked={picked.has(i.id)}
                    onChange={(e) => setMany([i.id], e.target.checked)}
                    className="h-4 w-4 accent-orange-600"
                  />
                  <span className="flex-1 text-sm text-neutral-800">
                    {i.name}
                    <span className="ml-1.5 text-xs text-neutral-400">({i.unit})</span>
                  </span>
                  {i.inReport && i.min > 0 && <span className="text-xs text-neutral-400">mínimo {fmt(i.min)}</span>}
                </label>
              ))}
            </div>
          </div>
        );
      })}

      {others.length > 0 && (
        <div className="rounded-lg border border-neutral-200 bg-white p-4">
          <p className="text-sm font-semibold text-neutral-900">Repetir esta seleção em outras lojas</p>
          <p className="mb-2 text-xs text-neutral-500">Lojas da mesma marca e do mesmo link de relato. Os mínimos que elas já têm não mudam.</p>
          <div className="flex flex-wrap gap-x-5 gap-y-1.5">
            {others.map((o) => (
              <label key={o.id} className="flex items-center gap-1.5 text-sm text-neutral-700">
                <input
                  type="checkbox"
                  checked={alsoIn.has(o.id)}
                  onChange={(e) =>
                    setAlsoIn((cur) => {
                      const next = new Set(cur);
                      if (e.target.checked) next.add(o.id);
                      else next.delete(o.id);
                      return next;
                    })
                  }
                  className="h-4 w-4 accent-orange-600"
                />
                {o.name}
              </label>
            ))}
            <button
              type="button"
              onClick={() => setAlsoIn((cur) => (cur.size === others.length ? new Set() : new Set(others.map((o) => o.id))))}
              className="text-xs font-medium text-orange-700 hover:text-orange-800"
            >
              {alsoIn.size === others.length ? "Desmarcar todas" : "Marcar todas"}
            </button>
          </div>
        </div>
      )}

      {message && <p className={`rounded-md px-3 py-2 text-sm ${message.kind === "error" ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>{message.text}</p>}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={pending || !changed}
          className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-400"
        >
          {pending ? "Salvando..." : "Salvar itens do relato"}
        </button>
        {changed && !pending && (
          <span className="text-xs text-neutral-500">
            {adding.length > 0 && `${adding.length} para entrar`}
            {adding.length > 0 && removing.length > 0 && " · "}
            {removing.length > 0 && `${removing.length} para sair`}
          </span>
        )}
      </div>
    </div>
  );
}
