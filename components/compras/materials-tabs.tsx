"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/compras/materias-primas", label: "Contagem de estoque" },
  { href: "/compras/materias-primas/relatorio", label: "Relatório de compras" },
  { href: "/compras/materias-primas/recebimento", label: "Recebimento em tempo real" },
  { href: "/compras/materias-primas/fornecedores", label: "Fornecedores" },
  { href: "/compras/materias-primas/historico", label: "Histórico de pedidos" },
  { href: "/compras/materias-primas/indicadores", label: "Indicadores" },
];

export function MaterialsTabs() {
  const pathname = usePathname();
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-neutral-200 print:hidden">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={cn(
            "shrink-0 border-b-2 px-3 py-2 text-sm",
            pathname === tab.href
              ? "border-[#6b5be6] font-bold text-neutral-700"
              : "border-transparent font-medium text-neutral-500 hover:text-neutral-800"
          )}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  );
}
