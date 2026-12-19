"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, RefreshCw, Smartphone } from "lucide-react";
import { rotateMaterialsToken } from "@/app/(app)/compras/materias-primas/actions";

/** O link que abre a contagem das matérias-primas no celular, sem login. */
export function MaterialsLinkCard({ token }: { token: string | null }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const path = token ? `/contar-materias/${token}` : null;

  function generate() {
    if (token && !window.confirm("Gerar um link novo? O link atual deixa de funcionar.")) return;
    setError(null);
    startTransition(async () => {
      const result = await rotateMaterialsToken();
      if (result.error) setError(result.error);
      else router.refresh();
    });
  }

  async function copy() {
    if (!path) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // área de transferência indisponível
    }
  }

  return (
    <section className="rounded-lg border border-neutral-200 bg-white px-4 py-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
        <Smartphone className="h-4 w-4 text-orange-600" />
        Contagem pelo celular
      </h2>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        {path && (
          <button
            type="button"
            onClick={copy}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Link copiado" : "Copiar link"}
          </button>
        )}
        {path && (
          <a href={path} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-xs text-orange-700 hover:underline">
            {path}
          </a>
        )}
        {!token && (
          <button
            type="button"
            onClick={generate}
            disabled={pending}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`} />
            Gerar link
          </button>
        )}
        {token && (
          <button
            type="button"
            onClick={generate}
            disabled={pending}
            title="Gera um link novo: o atual deixa de funcionar"
            className="ml-auto shrink-0 text-[11px] text-neutral-400 hover:text-red-600 hover:underline disabled:opacity-50"
          >
            Trocar o link
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </section>
  );
}
