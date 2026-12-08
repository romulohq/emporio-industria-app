"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/logistica", label: "Monitor" },
  { href: "/logistica/rotas", label: "Rotas do dia" },
  { href: "/logistica/motoristas", label: "Motoristas e veículos" },
  { href: "/logistica/mapa-do-bau", label: "Mapa do Baú" },
  { href: "/logistica/historico", label: "Histórico de entregas" },
  { href: "/logistica/relatorios", label: "Relatórios" },
  { href: "/logistica/configuracoes", label: "Configurações" },
] as const;

export function LogisticaTabs() {
  const pathname = usePathname();
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-neutral-200 print:hidden">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={cn(
            "shrink-0 border-b-2 px-3 py-2 text-sm font-medium",
            pathname === tab.href
              ? "border-neutral-800 font-bold text-neutral-900"
              : "border-transparent text-neutral-500 hover:text-neutral-800"
          )}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  );
}
