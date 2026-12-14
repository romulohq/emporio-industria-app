"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export type SuggestOption = { id: string; label: string; hint?: string };

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** Pontuação de uma sugestão: começa com o texto > começa uma palavra > contém. null = não combina. */
function score(label: string, query: string): number | null {
  if (!query) return 0;
  const full = fold(label);
  const words = query.split(/\s+/).filter(Boolean);
  if (!words.every((w) => full.includes(w))) return null;
  // "MP AÇÚCAR": quem digita "açúcar" quer o que começa por açúcar, sem contar o prefixo MP/SP do cadastro
  const text = full.replace(/^(mp|sp)\s+/, "");
  if (text.startsWith(query) || full.startsWith(query)) return 0;
  if (words.every((w) => text.split(/[\s(),/-]+/).some((t) => t.startsWith(w)))) return 1;
  return 2;
}

/** Destaca no nome a parte que combina com o que foi digitado (sem diferenciar acento ou maiúscula). */
function Highlighted({ label, query }: { label: string; query: string }) {
  const words = query.split(/\s+/).filter(Boolean);
  if (words.length === 0) return <>{label}</>;
  const folded = fold(label);
  // NFD pode mudar o comprimento; só destaca quando os tamanhos batem (nomes com acento comum batem)
  if (folded.length !== label.length) return <>{label}</>;
  const marks = new Array<boolean>(label.length).fill(false);
  for (const w of words) {
    let from = 0;
    for (;;) {
      const at = folded.indexOf(w, from);
      if (at === -1) break;
      for (let i = at; i < at + w.length; i++) marks[i] = true;
      from = at + w.length;
    }
  }
  const parts: { text: string; on: boolean }[] = [];
  for (let i = 0; i < label.length; i++) {
    const last = parts[parts.length - 1];
    if (last && last.on === marks[i]) last.text += label[i];
    else parts.push({ text: label[i], on: marks[i] });
  }
  return (
    <>
      {parts.map((p, i) =>
        p.on ? (
          <span key={i} className="font-bold text-orange-700">
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        )
      )}
    </>
  );
}

/**
 * Campo de texto com lista de sugestões própria (no lugar do datalist do navegador): busca sem diferenciar acento,
 * destaque do que foi digitado, navegação pelo teclado e aviso quando o texto vira um cadastro novo.
 */
export function SuggestInput({
  value,
  onChange,
  options,
  placeholder,
  ariaLabel,
  disabled,
  className,
  dataLineName,
  newItemLabel,
  emptyLabel = "Nenhum item encontrado.",
}: {
  value: string;
  onChange: (value: string) => void;
  options: SuggestOption[];
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  dataLineName?: string;
  /** quando o texto não existe na lista: "Cadastrar “X” como nova matéria-prima" (a lista só informa, o cadastro é feito ao salvar) */
  newItemLabel?: (typed: string) => string;
  emptyLabel?: string;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);

  const query = fold(value.trim());
  const { results, completesExisting } = useMemo(() => {
    const scored: { option: SuggestOption; rank: number }[] = [];
    for (const option of options) {
      const rank = score(option.label, query);
      if (rank !== null) scored.push({ option, rank });
    }
    scored.sort((a, b) => a.rank - b.rank);
    return { results: scored.slice(0, 40).map((s) => s.option), completesExisting: scored.some((x) => x.rank === 0) };
  }, [options, query]);

  const exact = useMemo(() => options.some((o) => fold(o.label.trim()) === query), [options, query]);
  // o aviso de cadastro novo só aparece quando o texto não está completando um item que já existe
  const showNew = !!newItemLabel && value.trim() !== "" && !exact && !completesExisting;

  function place() {
    const rect = inputRef.current?.getBoundingClientRect();
    if (!rect) return;
    const room = window.innerHeight - rect.bottom;
    const up = room < 220 && rect.top > room;
    setBox({ left: rect.left, top: up ? rect.top : rect.bottom, width: rect.width, up });
  }

  useLayoutEffect(() => {
    if (open) place();
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    function onScrollOrResize() {
      place();
    }
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open]);

  // mantém a sugestão ativa visível ao navegar pelo teclado
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function choose(option: SuggestOption) {
    onChange(option.label);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && open && results[active]) {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        role="combobox"
        autoComplete="off"
        disabled={disabled}
        data-line-name={dataLineName}
        className={className}
      />

      {open &&
        box &&
        createPortal(
          <div
            id={listId}
            ref={listRef}
            role="listbox"
            // não tira o foco do campo ao clicar numa sugestão
            onMouseDown={(e) => e.preventDefault()}
            style={{
              position: "fixed",
              left: box.left,
              width: Math.max(box.width, 280),
              ...(box.up ? { bottom: window.innerHeight - box.top + 4 } : { top: box.top + 4 }),
            }}
            className="z-50 max-h-72 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-1 shadow-xl ring-1 ring-black/5"
          >
            {results.length === 0 && !showNew && <p className="px-3 py-3 text-sm text-neutral-500">{emptyLabel}</p>}

            {results.map((option, index) => (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={index === active}
                data-index={index}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(option)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm text-neutral-800",
                  index === active ? "bg-orange-50" : "hover:bg-neutral-50"
                )}
              >
                <span className="min-w-0 truncate">
                  <Highlighted label={option.label} query={query} />
                </span>
                {option.hint && (
                  <span className="shrink-0 rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-500">
                    {option.hint}
                  </span>
                )}
              </button>
            ))}

            {showNew && (
              <div
                className={cn(
                  "flex items-start gap-2 rounded-lg px-3 py-2 text-sm text-orange-800",
                  results.length > 0 && "mt-1 border-t border-neutral-100 pt-2.5"
                )}
              >
                <Plus className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{newItemLabel!(value.trim())}</span>
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
