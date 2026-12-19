import Link from "next/link";
import { cn } from "@/lib/utils";
import { BRANDS, type Brand } from "@/lib/stores/brand";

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
            active === b.key ? "bg-[#6b5be6] text-white shadow-sm" : "text-neutral-600 hover:text-[#5a4bd1]"
          )}
        >
          Pedidos {b.label}
        </Link>
      ))}
    </div>
  );
}
