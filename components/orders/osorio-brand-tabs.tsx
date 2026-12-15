import Link from "next/link";
import { cn } from "@/lib/utils";
import { BRAND_BUTTON, BRANDS, type Brand } from "@/lib/stores/brand";

/** Pedidos Osório: uma aba por marca, cada uma com as suas lojas, rotas, prazos e romaneios. */
export function OsorioBrandTabs({ active }: { active: Brand }) {
  return (
    <div className="inline-flex rounded-full border border-neutral-200 bg-neutral-100 p-1 print:hidden">
      {BRANDS.map((b) => (
        <Link
          key={b.key}
          href={`/pedidos-osorio/${b.key}`}
          className={cn(
            "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
            active !== b.key && "text-neutral-600 hover:text-neutral-900"
          )}
          // cada marca na cor da sua logo (Pão: marrom e creme; Café: verde-oliva)
          style={active === b.key ? { backgroundColor: BRAND_BUTTON[b.key].bg, color: BRAND_BUTTON[b.key].fg } : undefined}
        >
          Pedidos {b.label}
        </Link>
      ))}
    </div>
  );
}
