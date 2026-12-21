"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Abas da tela de uma loja: dados e entrega, estoque mínimo e prazos. */
export function StoreTabs({ storeId }: { storeId: string }) {
  const pathname = usePathname();
  const base = `/admin/lojas/${storeId}`;
  const tabs = [
    { href: base, label: "Dados da loja" },
    { href: `${base}/itens-do-relato`, label: "Itens do relato" },
    { href: `${base}/estoque-minimo`, label: "Estoque mínimo" },
    { href: `${base}/prazos`, label: "Dias de entrega e prazos" },
  ];
  return (
    <div className="space-y-2">
      <Link href="/admin/lojas" className="text-sm font-medium text-orange-700 hover:text-orange-800">
        ← Voltar para as lojas
      </Link>
      <div className="flex gap-1 overflow-x-auto border-b border-neutral-200">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "shrink-0 border-b-2 px-3 py-2 text-sm",
              pathname === tab.href ? "border-[#6b5be6] font-bold text-neutral-700" : "border-transparent font-medium text-neutral-500 hover:text-neutral-800"
            )}
          >
            {tab.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
