"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { MoreVertical } from "lucide-react";
import { regenerateStoreToken } from "@/app/(app)/admin/lojas/actions";

const MENU_WIDTH = 224;
const MENU_HEIGHT = 216;

/**
 * Os três pontinhos da linha da loja. O menu é desenhado fora da tabela (ela tem rolagem e cortava o menu nas últimas
 * linhas) e se posiciona pela tela: abre para cima quando não há espaço embaixo.
 */
export function StoreRowMenu({ storeId }: { storeId: string }) {
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const open = position !== null;

  const close = useCallback(() => setPosition(null), []);

  function toggle() {
    if (open) return close();
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8));
    const fitsBelow = rect.bottom + 4 + MENU_HEIGHT <= window.innerHeight;
    const top = fitsBelow ? rect.bottom + 4 : Math.max(8, rect.top - 4 - MENU_HEIGHT);
    setPosition({ left, top });
  }

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      close();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open, close]);

  const item = "block px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50";

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        className="rounded p-2 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
        aria-label="Opções da loja"
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ position: "fixed", left: position.left, top: position.top, width: MENU_WIDTH }}
            className="z-50 rounded-md border border-neutral-200 bg-white py-1 text-left shadow-lg"
          >
            <Link href={`/admin/lojas/${storeId}`} className={item} onClick={close}>
              Editar loja
            </Link>
            <Link href={`/admin/lojas/${storeId}/itens-do-relato`} className={item} onClick={close}>
              Itens do relato de estoque
            </Link>
            <Link href={`/admin/lojas/${storeId}/estoque-minimo`} className={item} onClick={close}>
              Estoque mínimo
            </Link>
            <Link href={`/admin/lojas/${storeId}/prazos`} className={item} onClick={close}>
              Dias de entrega e prazos
            </Link>
            <form
              action={regenerateStoreToken}
              onSubmit={(e) => {
                // o link antigo da loja deixa de funcionar: pede confirmação
                if (!window.confirm("Gerar um novo link? O link atual desta loja deixa de funcionar.")) e.preventDefault();
                else close();
              }}
            >
              <input type="hidden" name="store_id" value={storeId} />
              <button type="submit" className="block w-full px-3 py-2 text-left text-sm text-neutral-500 hover:bg-neutral-50">
                Gerar novo link
              </button>
            </form>
          </div>,
          document.body
        )}
    </>
  );
}
