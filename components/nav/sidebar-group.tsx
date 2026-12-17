"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { labelClass } from "@/components/nav/nav-link";

/**
 * A menu item with a submenu that only opens when it is clicked (and stays open while the user is
 * inside its section). With the menu collapsed (icons only) the submenu stays hidden until it expands.
 */
export function SidebarGroup({
  label,
  icon,
  basePath,
  items,
}: {
  label: string;
  icon: React.ReactNode;
  /** the submenu counts as "inside" while the address starts with this path */
  basePath: string;
  items: { href: string; label: string }[];
}) {
  const pathname = usePathname();
  const inside = pathname.startsWith(basePath);
  const [clicked, setClicked] = useState(false);
  const open = inside || clicked;

  return (
    <div>
      <button
        type="button"
        onClick={() => setClicked((v) => !v)}
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-3 rounded-xl px-[15px] py-2.5 text-sm transition-colors hover:bg-neutral-100",
          inside ? "font-bold text-[#6b5be6]" : "font-medium text-neutral-600"
        )}
      >
        <span className="flex shrink-0">{icon}</span>
        <span className={labelClass}>{label}</span>
        <ChevronDown
          className={cn(
            "ml-auto h-4 w-4 text-neutral-400 opacity-0 transition-[transform,opacity] group-data-[open=true]/sb:opacity-100",
            open ? "" : "-rotate-90"
          )}
        />
      </button>
      {open && (
        <div className="ml-[22px] mt-0.5 space-y-0.5 border-l border-neutral-300 pl-3 group-data-[open=false]/sb:hidden">
          {items.map((child) => (
            <Link
              key={child.href}
              href={child.href}
              className={cn(
                "block whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition-colors hover:bg-neutral-100",
                pathname.startsWith(child.href) ? "bg-neutral-100 font-bold text-[#6b5be6]" : "font-medium text-neutral-600 hover:text-neutral-900"
              )}
            >
              {child.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
