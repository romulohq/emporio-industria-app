"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { CollaboratorSheet } from "@/components/orders/collaborator-sheet";
import type { ResponseSheet } from "@/lib/orders/response-sheet";

/**
 * Imprime uma folha do romaneio sem sair da tela: ela entra direto no <body> e, na impressão,
 * é a única coisa que aparece (ver .print-portal no globals.css).
 */
export function SheetPrint({ sheet, onDone }: { sheet: ResponseSheet; onDone: () => void }) {
  useEffect(() => {
    window.addEventListener("afterprint", onDone);
    // um instante para a folha entrar na página antes de abrir a janela de impressão
    const timer = window.setTimeout(() => window.print(), 50);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", onDone);
    };
  }, [onDone]);

  return createPortal(
    <div className="print-portal">
      <CollaboratorSheet
        subtitle={sheet.subtitle}
        stockSentNote={sheet.stockSentNote}
        title={sheet.title}
        items={sheet.items}
        isFirst
        checkColumnLabel="Recebido ✓"
        stockColumns
      />
    </div>,
    document.body
  );
}
