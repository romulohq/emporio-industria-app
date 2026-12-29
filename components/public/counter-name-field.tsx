"use client";

import { useState, useSyncExternalStore } from "react";

const KEY = "contagem-nome";
const subscribe = () => () => {};
const saved = () => window.localStorage.getItem(KEY) ?? "";

/** Quem está contando: vai no aviso para a equipe. O aparelho lembra o nome para a próxima vez. */
export function CounterNameField() {
  const stored = useSyncExternalStore(subscribe, saved, () => "");
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <label className="block rounded-xl border border-neutral-200 bg-white px-4 py-3">
      <span className="mb-1 block text-sm font-medium text-neutral-700">Seu nome</span>
      <input
        name="counted_name"
        value={typed ?? stored}
        onChange={(e) => {
          setTyped(e.target.value);
          window.localStorage.setItem(KEY, e.target.value);
        }}
        required
        maxLength={40}
        autoComplete="name"
        placeholder="Ex.: Maria"
        className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-base focus:border-orange-500 focus:outline-none"
      />
    </label>
  );
}
