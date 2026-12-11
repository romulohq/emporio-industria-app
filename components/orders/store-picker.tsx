"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Escolha das lojas do romaneio: caixas de seleção. Sem nenhuma marcada = todas as lojas.
 * As lojas escolhidas vão na URL (?loja=id1,id2), então o endereço pode ser guardado ou compartilhado.
 */
export function StorePicker({
  date,
  options,
  basePath = "/pedidos",
}: {
  date: string;
  options: { value: string; label: string }[];
  basePath?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const validIds = new Set(options.map((o) => o.value));
  const fromUrl = (searchParams.get("loja") ?? "").split(",").filter((id) => validIds.has(id));
  // a URL é a fonte da verdade; o estado otimista só deixa a caixa marcar na hora, antes da página recarregar
  const [selected, setSelected] = useOptimistic<string[], string[]>(fromUrl, (_current, next) => next);
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function apply(next: string[]) {
    const params = new URLSearchParams({ date });
    if (next.length) params.set("loja", next.join(","));
    startTransition(() => {
      setSelected(next);
      router.replace(`${basePath}/dia/imprimir-romaneio?${params.toString()}`);
    });
  }

  function toggle(id: string) {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    // se marcou todas uma a uma, é o mesmo que "todas as lojas"
    apply(next.length === options.length ? [] : next);
  }

  const summary =
    selected.length === 0
      ? "Todas as lojas"
      : selected.length === 1
        ? (options.find((o) => o.value === selected[0])?.label ?? "1 loja")
        : `${selected.length} lojas selecionadas`;

  const row = "flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-neutral-800 hover:bg-neutral-50";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-56 items-center justify-between gap-2 rounded-md border border-neutral-300 bg-white px-3 py-2 text-left text-base shadow-sm focus:border-orange-600 focus:outline-none focus:ring-1 focus:ring-orange-600 sm:text-sm"
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-neutral-500" />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 max-h-80 w-72 overflow-y-auto rounded-md border border-neutral-200 bg-white py-1 shadow-lg">
          <label className={cn(row, "border-b border-neutral-100 font-medium")}>
            <input
              type="checkbox"
              checked={selected.length === 0}
              onChange={() => apply([])}
              className="h-4 w-4 accent-orange-600"
            />
            Todas as lojas
          </label>
          {options.map((o) => (
            <label key={o.value} className={row}>
              <input
                type="checkbox"
                checked={selected.includes(o.value)}
                onChange={() => toggle(o.value)}
                className="h-4 w-4 accent-orange-600"
              />
              <span className="flex-1">{o.label}</span>
              {selected.includes(o.value) && <Check className="h-3.5 w-3.5 text-orange-600" />}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
