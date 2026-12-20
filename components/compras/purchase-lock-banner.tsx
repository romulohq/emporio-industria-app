import { Lock } from "lucide-react";

/** Aviso para todos os usuários: alguém iniciou um processo de compras e o estoque está sendo usado para as cotações. */
export function PurchaseLockBanner({ byName, className = "" }: { byName: string; className?: string }) {
  return (
    <div role="status" className={`flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 ${className}`}>
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
        <Lock className="h-4 w-4" aria-hidden />
      </span>
      <div>
        <p className="text-sm font-semibold text-amber-900">{byName} está em processo de compras!</p>
        <p className="text-xs text-amber-800/80">(caso queira atualizar o estoque entre em contato)</p>
      </div>
    </div>
  );
}
