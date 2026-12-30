import { ChefHat } from "lucide-react";

/** Aviso ao lado do produto que está no cronograma de produção de hoje; a ação marcada aparece ao passar o mouse. */
export function InProductionBadge({ action }: { action: string }) {
  const text = `Em produção hoje: ${action}`;
  return (
    <span
      role="img"
      aria-label={text}
      title={text}
      className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-50 to-emerald-100 text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
    >
      <ChefHat className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
      <span className="absolute -right-0.5 -top-0.5 flex h-2 w-2" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white" />
      </span>
    </span>
  );
}
