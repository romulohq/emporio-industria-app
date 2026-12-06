"use client";

import { useFormStatus } from "react-dom";

/** Botão grande do app do motorista: some o clique duplo enquanto envia. */
export function BigButton({ children, className = "", style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      style={style}
      className={`h-14 w-full rounded-xl text-base font-bold tracking-wide transition active:scale-[0.99] disabled:opacity-60 ${className}`}
    >
      {pending ? "Enviando…" : children}
    </button>
  );
}
