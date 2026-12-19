"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ChevronDown, ChevronRight, Check, ListChecks, Copy, EyeOff, Eye, Flag, Printer, Search, ShoppingBag, Truck, X } from "lucide-react";
import { finalizePurchases, saveDraftItems } from "@/app/(app)/compras/materias-primas/relatorio/actions";
import { coverageOf, type CoverageLevel } from "@/lib/stock/coverage";
import { groupMaterials, parseQuantity } from "@/lib/compras/stock-materials";
import { groupOrderForPrint, inOrder, orderProgress, supplierOrderText } from "@/lib/compras/purchases";

export type ReportRow = {
  id: string;
  name: string;
  groupName: string;
  unit: string;
  min: number;
  position: number;
  stock: number | null;
  stockDate: string | null;
  /** fornecedores cadastrados para este item (aparecem primeiro na lista) */
  supplierIds: string[];
};
export type SupplierOption = { id: string; name: string; contact: string; phone: string };
export type DraftRow = {
  hidden: boolean;
  flagged: boolean;
  supplierId: string | null;
  quantity: number | null;
  unit: string | null;
  /** prazo de entrega em dias (1 a 30); a previsão sai da data da compra + este prazo */
  leadDays: number;
  ordered: boolean;
};

const DEFAULT_LEAD_DAYS = 3;
const LEAD_DAY_OPTIONS = Array.from({ length: 30 }, (_, i) => i + 1);
const EMPTY: DraftRow = { hidden: false, flagged: false, supplierId: null, quantity: null, unit: null, leadDays: DEFAULT_LEAD_DAYS, ordered: false };
/** Quantidade sugerida para comprar: o que falta para chegar ao mínimo (vazia quando não falta nada ou não há contagem). */
function suggestedQuantity(row: ReportRow): number | null {
  const cov = row.stock === null ? null : coverageOf(row.stock, row.min);
  return cov && cov.missing > 0 ? cov.missing : null;
}
const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const dayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

type Filter = "all" | "low" | "flagged" | "hidden" | "order";
type Sort = "setor" | "nome" | "estoque" | "fornecedor";
type Patch = Partial<DraftRow>;

const LEVEL_DOT: Record<CoverageLevel, string> = { ok: "bg-green-500", warn: "bg-amber-400", low: "bg-red-500", none: "bg-neutral-300" };

/**
 * Relatório de compras: o último estoque de cada matéria-prima, onde se seleciona, oculta, marca e classifica os itens,
 * relaciona cada um a um fornecedor e marca que o pedido foi feito. Ao finalizar, a compra segue para o Recebimento.
 */
export function PurchaseReport({
  rows,
  suppliers,
  initialDrafts,
}: {
  rows: ReportRow[];
  suppliers: SupplierOption[];
  initialDrafts: Record<string, DraftRow>;
}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>(initialDrafts);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("setor");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const draftsRef = useRef(drafts);

  const supplierById = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);
  const draftOf = (id: string): DraftRow => drafts[id] ?? EMPTY;
  const rowById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);

  /** Aplica a mudança na tela na hora e salva no servidor; se o servidor recusar, volta ao que estava. */
  async function apply(ids: string[], patch: Patch) {
    if (ids.length === 0) return;
    const before = draftsRef.current;
    const next = { ...before };
    // ao marcar "pedido feito" sem quantidade digitada, vale a quantidade sugerida (o que falta para o mínimo)
    const quantities: Record<string, number> = {};
    if (patch.ordered === true && patch.quantity === undefined) {
      for (const id of ids) {
        const row = rowById.get(id);
        const sug = row ? suggestedQuantity(row) : null;
        if (sug !== null && (before[id] ?? EMPTY).quantity === null) quantities[id] = sug;
      }
    }
    for (const id of ids) {
      const cur = before[id] ?? EMPTY;
      const merged = { ...cur, ...patch, ...(quantities[id] !== undefined ? { quantity: quantities[id] } : {}) };
      // trocar o fornecedor desfaz o "pedido feito" (o servidor faz o mesmo)
      if (patch.supplierId !== undefined && patch.ordered === undefined) merged.ordered = false;
      next[id] = merged;
    }
    draftsRef.current = next;
    setDrafts(next);
    setMessage(null);
    const server: Record<string, unknown> = {};
    if (patch.hidden !== undefined) server.hidden = patch.hidden;
    if (patch.flagged !== undefined) server.flagged = patch.flagged;
    if (patch.supplierId !== undefined) server.supplier_id = patch.supplierId;
    if (patch.quantity !== undefined) server.quantity = patch.quantity;
    if (patch.unit !== undefined) server.unit = patch.unit;
    if (patch.leadDays !== undefined) server.lead_days = patch.leadDays;
    if (patch.ordered !== undefined) server.ordered = patch.ordered;
    try {
      const result = await saveDraftItems({ material_ids: ids, patch: server, quantities });
      if (result.error) throw new Error(result.error);
    } catch (e) {
      draftsRef.current = before;
      setDrafts(before);
      setMessage({ kind: "error", text: e instanceof Error && e.message ? e.message : "Sem conexão: a alteração não foi salva." });
    }
  }

  // --- números da barra de progresso ---
  const progress = useMemo(() => orderProgress(rows.map((r) => draftOf(r.id))), [rows, drafts]); // eslint-disable-line react-hooks/exhaustive-deps
  const hiddenCount = useMemo(() => rows.filter((r) => (drafts[r.id] ?? EMPTY).hidden).length, [rows, drafts]);
  const isLow = (r: ReportRow) => r.stock !== null && r.min > 0 && r.stock < r.min;
  const counts = useMemo(() => {
    let low = 0;
    let flagged = 0;
    let order = 0;
    for (const r of rows) {
      const d = drafts[r.id] ?? EMPTY;
      if (d.hidden) continue;
      if (isLow(r)) low += 1;
      if (d.flagged) flagged += 1;
      if (inOrder(d)) order += 1;
    }
    return { all: rows.length - hiddenCount, low, flagged, order, hidden: hiddenCount };
  }, [rows, drafts, hiddenCount]);

  // --- lista visível: filtro, pesquisa e classificação ---
  const needle = fold(query.trim());
  const visible = useMemo(() => {
    const list = rows.filter((r) => {
      const d = drafts[r.id] ?? EMPTY;
      if (filter === "hidden") return d.hidden;
      if (d.hidden) return false;
      if (filter === "low" && !isLow(r)) return false;
      if (filter === "flagged" && !d.flagged) return false;
      if (filter === "order" && !inOrder(d)) return false;
      return !needle || fold(r.name).includes(needle);
    });
    const supplierName = (r: ReportRow) => {
      const id = (drafts[r.id] ?? EMPTY).supplierId;
      return id ? (supplierById.get(id)?.name ?? "") : "";
    };
    if (sort === "nome") return [...list].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    if (sort === "estoque") {
      const ratio = (r: ReportRow) => coverageOf(r.stock ?? 0, r.min).ratio ?? 99;
      return [...list].sort((a, b) => ratio(a) - ratio(b) || a.name.localeCompare(b.name, "pt-BR"));
    }
    if (sort === "fornecedor") {
      // cada fornecedor com seus itens e, por último, o que ainda não tem fornecedor
      return [...list].sort((a, b) => {
        const sa = supplierName(a);
        const sb = supplierName(b);
        if (!sa !== !sb) return sa ? -1 : 1;
        return sa.localeCompare(sb, "pt-BR") || a.position - b.position;
      });
    }
    return [...list].sort((a, b) => a.position - b.position);
  }, [rows, drafts, filter, needle, sort, supplierById]);

  const sections = useMemo(() => {
    if (sort === "setor") return groupMaterials(visible).map((g) => ({ key: g.groupName, title: g.groupName, supplier: null as SupplierOption | null, rows: g.rows }));
    if (sort === "fornecedor") {
      const out: { key: string; title: string; supplier: SupplierOption | null; rows: ReportRow[] }[] = [];
      for (const r of visible) {
        const sid = (drafts[r.id] ?? EMPTY).supplierId;
        const key = sid ?? "sem";
        let section = out.find((s) => s.key === key);
        if (!section) {
          section = { key, title: sid ? (supplierById.get(sid)?.name ?? "Fornecedor") : "Sem fornecedor", supplier: sid ? (supplierById.get(sid) ?? null) : null, rows: [] };
          out.push(section);
        }
        section.rows.push(r);
      }
      return out;
    }
    return [{ key: "todos", title: "", supplier: null, rows: visible }];
  }, [visible, sort, drafts, supplierById]);

  // ações em massa (menu da coluna Ações): valem para os itens que estão na lista, respeitando o filtro e a pesquisa
  const bulkActions: BulkAction[] = [
    {
      label: "Marcar como pedido feito os itens que já têm fornecedor",
      ids: visible.filter((r) => draftOf(r.id).supplierId !== null && !draftOf(r.id).ordered).map((r) => r.id),
      patch: { ordered: true },
    },
    { label: "Desfazer o pedido feito", ids: visible.filter((r) => draftOf(r.id).ordered).map((r) => r.id), patch: { ordered: false } },
    { label: "Marcar todos com a bandeira", ids: visible.filter((r) => !draftOf(r.id).flagged).map((r) => r.id), patch: { flagged: true } },
    { label: "Tirar a bandeira de todos", ids: visible.filter((r) => draftOf(r.id).flagged).map((r) => r.id), patch: { flagged: false } },
  ];

  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // na visão por fornecedor, "Sem fornecedor" começa recolhido (são os itens que não entraram no pedido)
  const [semOpen, setSemOpen] = useState(false);
  const isCollapsed = (key: string) => (sort === "fornecedor" && key === "sem" ? !semOpen : collapsed.has(key));
  function toggleSection(key: string) {
    if (sort === "fornecedor" && key === "sem") {
      setSemOpen((v) => !v);
      return;
    }
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // --- seleção ---
  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const allVisibleSelected = visible.length > 0 && visible.every((r) => selected.has(r.id));
  function toggleAllVisible() {
    setSelected(allVisibleSelected ? new Set() : new Set(visible.map((r) => r.id)));
  }
  const selectedIds = [...selected].filter((id) => visible.some((r) => r.id === id));

  async function copyOrder(sectionKey: string, supplierLabel: string, list: ReportRow[]) {
    const items = list
      .filter((r) => inOrder(draftOf(r.id)))
      .map((r) => ({ name: r.name, quantity: draftOf(r.id).quantity, unit: draftOf(r.id).unit ?? r.unit }));
    if (items.length === 0) return;
    try {
      await navigator.clipboard.writeText(supplierOrderText(supplierLabel, items));
      setCopied(sectionKey);
      setTimeout(() => setCopied((c) => (c === sectionKey ? null : c)), 1800);
    } catch {
      setMessage({ kind: "error", text: "Não foi possível copiar o pedido." });
    }
  }

  /** Imprime o pedido (itens marcados, com fornecedor ou já pedidos), separado por fornecedor, sem sair da tela. */
  function printOrder() {
    const items = rows
      .filter((r) => inOrder(draftOf(r.id)))
      .map((r) => {
        const d = draftOf(r.id);
        return { name: r.name, quantity: d.quantity ?? suggestedQuantity(r), unit: d.unit ?? r.unit, supplierId: d.supplierId, position: r.position };
      });
    if (items.length === 0) {
      setMessage({ kind: "error", text: "Não há itens no pedido para imprimir. Marque itens ou relacione-os com um fornecedor." });
      return;
    }
    const groups = groupOrderForPrint(items, (id) => supplierById.get(id)?.name ?? "Fornecedor");
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const today = new Date().toLocaleDateString("pt-BR");
    const body = groups
      .map((g) => {
        const sup = g.supplierId ? supplierById.get(g.supplierId) : null;
        const contact = sup ? [sup.contact, sup.phone].filter(Boolean).join(" · ") : "";
        const lines = g.items
          .map((i) => `<tr><td>${esc(i.name)}</td><td class="q">${i.quantity !== null ? esc(fmt(i.quantity) + (i.unit ? " " + i.unit : "")) : ""}</td></tr>`)
          .join("");
        return `<section><h2>${esc(g.supplierName)}<small>${esc(contact)}</small></h2><table>${lines}</table></section>`;
      })
      .join("");
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Pedido de compras</title><style>
      body{font-family:Arial,sans-serif;color:#171717;margin:24px;font-size:13px}
      h1{font-size:18px;margin:0 0 2px}.d{color:#737373;margin:0 0 18px}
      section{break-inside:avoid;margin-bottom:18px}
      h2{font-size:14px;margin:0 0 6px;padding-bottom:4px;border-bottom:2px solid #171717}
      h2 small{font-weight:normal;color:#737373;margin-left:10px;font-size:12px}
      table{width:100%;border-collapse:collapse}td{padding:5px 2px;border-bottom:1px solid #e5e5e5}.q{text-align:right;white-space:nowrap;width:30%}
    </style></head><body><h1>Pedido de compras</h1><p class="d">${today}</p>${body}</body></html>`;
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) {
      frame.remove();
      setMessage({ kind: "error", text: "Não foi possível abrir a impressão." });
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 60_000);
  }

  // --- finalizar ---
  const readySuppliers = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) {
      const d = drafts[r.id] ?? EMPTY;
      if (d.ordered && !d.hidden && d.supplierId) map.set(d.supplierId, (map.get(d.supplierId) ?? 0) + 1);
    }
    return [...map.entries()].map(([id, n]) => ({ name: supplierById.get(id)?.name ?? "Fornecedor", n })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [rows, drafts, supplierById]);

  async function finalize() {
    setFinalizing(true);
    const result = await finalizePurchases();
    setFinalizing(false);
    if (result.error) {
      setConfirming(false);
      setMessage({ kind: "error", text: result.error });
      return;
    }
    router.push("/compras/materias-primas/recebimento");
  }

  // filtros em controle segmentado: discreto, com a contagem em cinza ao lado do nome
  const FILTERS: { key: Filter; label: string }[] = [
    { key: "all", label: "Todos" },
    { key: "low", label: "Abaixo do mínimo" },
    { key: "flagged", label: "Marcados" },
    { key: "hidden", label: "Ocultos" },
    { key: "order", label: "No pedido" },
  ];

  return (
    <div className="space-y-3">
      {/* 1) finalizar: a ação principal, sozinha no topo */}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={progress.readyToFinalize === 0}
          onClick={() => setConfirming(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ShoppingBag className="h-4 w-4" />
          Finalizar compras{progress.readyToFinalize > 0 ? ` (${progress.readyToFinalize})` : ""}
        </button>
      </div>

      {progress.readyToFinalize === 0 && (
        <p className="rounded-md bg-orange-50 px-3 py-2 text-sm text-orange-800">
          {progress.inOrder === 0
            ? "Para começar: relacione os itens a comprar com um fornecedor."
            : "Para finalizar: clique na sacola de cada item (ou em “Marcar itens com fornecedor como pedido feito”, na setinha de Ações) quando o pedido ao fornecedor for feito. Só os itens com pedido feito seguem para o Recebimento."}
        </p>
      )}

      {/* 2) ferramentas: pesquisar, classificar, agrupar por fornecedor e imprimir */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pesquisar item"
            className="w-48 rounded-lg border border-neutral-300 py-1.5 pl-8 pr-2 text-base focus:border-orange-500 focus:outline-none sm:text-sm"
          />
        </label>
        <label className="flex items-center gap-1.5 text-sm text-neutral-600">
          Classificar
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-base sm:text-sm"
          >
            <option value="setor">Setor da lista</option>
            <option value="nome">Nome (A–Z)</option>
            <option value="estoque">Menor estoque primeiro</option>
            <option value="fornecedor">Fornecedor</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => setSort(sort === "fornecedor" ? "setor" : "fornecedor")}
          aria-pressed={sort === "fornecedor"}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
            sort === "fornecedor" ? "border-orange-300 bg-orange-50 text-orange-700" : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50"
          }`}
        >
          <Truck className="h-4 w-4" />
          Agrupar por fornecedor
        </button>
        <button
          type="button"
          onClick={printOrder}
          title="Imprime o pedido separado por fornecedor"
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
        >
          <Printer className="h-4 w-4" />
          Imprimir
        </button>
        <span className="md:hidden">
          <BulkActionsMenu actions={bulkActions} onRun={(ids, patch) => apply(ids, patch)} label="Ações em massa" />
        </span>
      </div>

      {/* 3) filtros */}
      <div role="group" aria-label="Filtrar itens" className="inline-flex max-w-full overflow-x-auto rounded-lg bg-neutral-100 p-0.5">
        {FILTERS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] transition-colors ${
              filter === key ? "bg-white font-semibold text-neutral-900 shadow-sm" : "font-medium text-neutral-500 hover:text-neutral-800"
            }`}
          >
            {label}
            <span className={`ml-1.5 text-xs tabular-nums ${filter === key ? "text-orange-600" : "text-neutral-400"}`}>{counts[key]}</span>
          </button>
        ))}
      </div>

      {message && (
        <p className={`rounded-md px-3 py-2 text-sm ${message.kind === "error" ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>{message.text}</p>
      )}

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 bg-white p-6 text-center text-sm text-neutral-500">
          {filter === "hidden" ? "Nenhum item oculto." : "Nenhum item neste filtro."}
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
          <div className="hidden items-center gap-3 border-b border-neutral-200 bg-neutral-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-neutral-500 md:grid md:grid-cols-[1.25rem_minmax(0,1.5fr)_6.5rem_6.5rem_9.5rem_minmax(11rem,1.1fr)_7.5rem_6.5rem]">
            <input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible} aria-label="Selecionar todos os itens da lista" className="h-4 w-4 accent-orange-600" />
            <span>Item</span>
            <span className="text-right">Estoque mínimo</span>
            <span className="text-right">Estoque</span>
            <span>Quantidade</span>
            <span>Fornecedor</span>
            <span>Prazo</span>
            <span className="flex items-center justify-end gap-0.5">
              Ações
              <BulkActionsMenu actions={bulkActions} onRun={(ids, patch) => apply(ids, patch)} />
            </span>
          </div>

          {sections.map((section) => {
            const closed = isCollapsed(section.key);
            return (
              <div key={section.key}>
                {section.title && (
                  <div className="flex items-center gap-2 border-b border-neutral-100 bg-neutral-50/70 px-3 py-2">
                    <button type="button" onClick={() => toggleSection(section.key)} className="flex flex-1 items-center gap-2 text-left" aria-expanded={!closed}>
                      <ChevronRight className={`h-4 w-4 text-neutral-400 transition-transform ${closed ? "" : "rotate-90"}`} />
                      <span className="text-sm font-semibold uppercase tracking-wide text-neutral-600">{section.title}</span>
                      <span className="text-xs text-neutral-400">· {section.rows.length} {section.rows.length === 1 ? "item" : "itens"}</span>
                      {section.supplier && (section.supplier.contact || section.supplier.phone) && (
                        <span className="hidden text-xs text-neutral-400 sm:inline">
                          · {[section.supplier.contact, section.supplier.phone].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </button>
                    {sort === "fornecedor" && section.supplier && (
                      <button
                        type="button"
                        onClick={() => copyOrder(section.key, section.title, section.rows)}
                        className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
                      >
                        {copied === section.key ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied === section.key ? "Copiado" : "Copiar pedido"}
                      </button>
                    )}
                  </div>
                )}
                {!closed &&
                  section.rows.map((r) => (
                    <ReportItem
                      key={r.id}
                      row={r}
                      draft={draftOf(r.id)}
                      suppliers={suppliers}
                      selected={selected.has(r.id)}
                      onSelect={() => toggleRow(r.id)}
                      onChange={(patch) => apply([r.id], patch)}
                    />
                  ))}
              </div>
            );
          })}
        </div>
      )}

      {/* ações em lote: aparecem quando há itens selecionados */}
      {selectedIds.length > 0 && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-orange-300 bg-white p-3 shadow-lg">
          <span className="text-sm font-semibold text-neutral-800">{selectedIds.length} selecionado{selectedIds.length > 1 ? "s" : ""}</span>
          <select
            value=""
            onChange={(e) => e.target.value && apply(selectedIds, { supplierId: e.target.value })}
            className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-base sm:text-sm"
            aria-label="Relacionar os selecionados com um fornecedor"
          >
            <option value="">Relacionar com fornecedor…</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <BulkButton onClick={() => apply(selectedIds, { flagged: true })} icon={<Flag className="h-4 w-4" />} label="Marcar" />
          <BulkButton onClick={() => apply(selectedIds, { flagged: false })} icon={<Flag className="h-4 w-4 opacity-40" />} label="Desmarcar" />
          {filter === "hidden" ? (
            <BulkButton onClick={() => apply(selectedIds, { hidden: false })} icon={<Eye className="h-4 w-4" />} label="Mostrar" />
          ) : (
            <BulkButton onClick={() => apply(selectedIds, { hidden: true })} icon={<EyeOff className="h-4 w-4" />} label="Ocultar" />
          )}
          <button type="button" onClick={() => setSelected(new Set())} className="ml-auto rounded-lg px-2 py-1.5 text-sm text-neutral-500 hover:bg-neutral-100">
            Limpar seleção
          </button>
        </div>
      )}

      {confirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Finalizar compras">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-semibold text-neutral-900">Finalizar compras</h3>
              <button type="button" onClick={() => setConfirming(false)} className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100" aria-label="Fechar">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-sm text-neutral-600">
              {progress.readyToFinalize} {progress.readyToFinalize === 1 ? "item pedido segue" : "itens pedidos seguem"} para o <b>Recebimento em tempo real</b>, agrupados por fornecedor:
            </p>
            <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto rounded-lg bg-neutral-50 p-3 text-sm">
              {readySuppliers.map((s) => (
                <li key={s.name} className="flex justify-between gap-3">
                  <span className="font-medium text-neutral-800">{s.name}</span>
                  <span className="tabular-nums text-neutral-500">{s.n} {s.n === 1 ? "item" : "itens"}</span>
                </li>
              ))}
            </ul>
            {progress.inOrder - progress.ordered > 0 && (
              <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {progress.inOrder - progress.ordered} {progress.inOrder - progress.ordered === 1 ? "item do pedido ainda não foi marcado" : "itens do pedido ainda não foram marcados"} como pedido feito e
                ficam aqui no relatório.
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirming(false)} disabled={finalizing} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
                Voltar
              </button>
              <button type="button" onClick={finalize} disabled={finalizing} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60">
                {finalizing ? "Finalizando..." : "Finalizar compras"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type BulkAction = { label: string; ids: string[]; patch: Patch };

/** Setinha ao lado de "Ações": menu com ações em massa sobre os itens da lista. */
function BulkActionsMenu({ actions, onRun, label }: { actions: BulkAction[]; onRun: (ids: string[], patch: Patch) => void; label?: string }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos]);

  function toggle() {
    if (pos) return setPos(null);
    const r = buttonRef.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={pos !== null}
        aria-label="Ações em massa"
        title="Ações em massa"
        className={`inline-flex items-center gap-1 rounded-md p-1 normal-case tracking-normal text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-800 ${label ? "border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium" : ""}`}
      >
        {label && <ListChecks className="h-4 w-4" />}
        {label}
        <ChevronDown className="h-4 w-4" />
      </button>
      {pos && (
        <div
          ref={menuRef}
          role="menu"
          style={{ position: "fixed", top: pos.top, right: pos.right }}
          className="z-50 w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-neutral-200 bg-white p-1 text-left normal-case tracking-normal shadow-lg"
        >
          <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Ações em massa · itens da lista</p>
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              disabled={a.ids.length === 0}
              onClick={() => {
                setPos(null);
                onRun(a.ids, a.patch);
              }}
              className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:text-neutral-300 disabled:hover:bg-transparent"
            >
              <span>{a.label}</span>
              <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-xs tabular-nums text-neutral-500">{a.ids.length}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function BulkButton({ onClick, icon, label }: { onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
      {icon}
      {label}
    </button>
  );
}

function ReportItem({
  row,
  draft,
  suppliers,
  selected,
  onSelect,
  onChange,
}: {
  row: ReportRow;
  draft: DraftRow;
  suppliers: SupplierOption[];
  selected: boolean;
  onSelect: () => void;
  onChange: (patch: Patch) => void;
}) {
  const cov = row.stock === null ? null : coverageOf(row.stock, row.min);
  const level: CoverageLevel = cov?.level ?? "none";
  const suggested = suggestedQuantity(row);
  const unit = draft.unit ?? row.unit;
  const mine = suppliers.filter((s) => row.supplierIds.includes(s.id));
  const others = suppliers.filter((s) => !row.supplierIds.includes(s.id));
  const canOrder = draft.supplierId !== null;

  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-neutral-100 px-3 py-2.5 last:border-b-0 md:grid md:grid-cols-[1.25rem_minmax(0,1.5fr)_6.5rem_6.5rem_9.5rem_minmax(11rem,1.1fr)_7.5rem_6.5rem] ${
        selected ? "bg-orange-50/50" : draft.ordered ? "bg-green-50/40" : ""
      } ${draft.hidden ? "opacity-60" : ""}`}
    >
      <input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Selecionar ${row.name}`} className="h-4 w-4 accent-orange-600" />

      <div className="min-w-0 flex-1 md:flex-none">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${LEVEL_DOT[level]}`} title={cov?.ratio !== null && cov ? `${Math.round((cov.ratio ?? 0) * 100)}% do mínimo` : "Sem mínimo ou sem contagem"} />
          <span className="truncate text-sm font-medium text-neutral-900">{row.name}</span>
          {draft.flagged && <Flag className="h-3.5 w-3.5 shrink-0 fill-orange-500 text-orange-500" aria-label="Marcado" />}
        </div>
      </div>

      <p className="text-right text-base tabular-nums text-neutral-700" title="Estoque mínimo">
        <span className="mr-1 text-xs text-neutral-400 md:hidden">mín.</span>
        {fmt(row.min)}
        <span className="ml-1 text-sm text-neutral-500">{row.unit}</span>
      </p>

      <div className="text-right">
        {row.stock === null ? (
          <span className="text-sm text-neutral-300">—</span>
        ) : (
          <>
            <span className={`text-sm font-semibold tabular-nums ${level === "low" ? "text-red-600" : level === "warn" ? "text-amber-700" : "text-neutral-800"}`}>{fmt(row.stock)}</span>
            <span className="ml-1 text-xs text-neutral-400">{row.unit}</span>
            {row.stockDate && (
              <>
                <p className="text-[11px] leading-none text-neutral-500">{dayLabel(row.stockDate)}</p>
                <p className="mt-0.5 text-[10px] leading-none text-neutral-400" title="Dia em que este item foi contado pela última vez no estoque">
                  última contagem
                </p>
              </>
            )}
          </>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <QuantityInput value={draft.quantity} placeholder={suggested !== null ? fmt(suggested) : "Qtd."} onCommit={(q) => onChange({ quantity: q })} label={`Quantidade de ${row.name}`} />
        <input
          defaultValue={unit}
          key={unit}
          maxLength={12}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== unit) onChange({ unit: v });
          }}
          aria-label={`Medida de ${row.name}`}
          className="w-14 rounded-md border border-neutral-300 px-1.5 py-1.5 text-base sm:text-sm"
        />
      </div>

      <select
        value={draft.supplierId ?? ""}
        onChange={(e) => onChange({ supplierId: e.target.value || null })}
        aria-label={`Fornecedor de ${row.name}`}
        className={`w-full rounded-lg border px-2 py-1.5 text-base sm:text-sm ${draft.supplierId ? "border-neutral-300 bg-white text-neutral-900" : "border-dashed border-neutral-300 bg-neutral-50 text-neutral-400"}`}
      >
        <option value="">Relacionar fornecedor…</option>
        {mine.length > 0 && (
          <optgroup label="Fornecem este item">
            {mine.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label={mine.length > 0 ? "Outros fornecedores" : "Fornecedores"}>
          {others.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </optgroup>
      </select>

      <label
        title="Prazo de entrega em dias, contado desde o dia do pedido (ex.: pedido na segunda, 3 dias = até quarta, 23:59)"
        className="relative flex w-full items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-neutral-700 focus-within:ring-2 focus-within:ring-orange-300"
      >
        <CalendarClock className="h-4 w-4 shrink-0 text-orange-600" aria-hidden />
        <select
          value={draft.leadDays}
          onChange={(e) => onChange({ leadDays: Number(e.target.value) })}
          aria-label={`Prazo de entrega de ${row.name}, em dias`}
          className="w-full cursor-pointer appearance-none bg-transparent text-base font-medium outline-none sm:text-sm"
        >
          {LEAD_DAY_OPTIONS.map((d) => (
            <option key={d} value={d}>
              {d} {d === 1 ? "dia" : "dias"}
            </option>
          ))}
        </select>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
      </label>

      <div className="ml-auto flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={() => onChange({ flagged: !draft.flagged })}
          title={draft.flagged ? "Desmarcar" : "Marcar"}
          aria-pressed={draft.flagged}
          className={`rounded-lg p-1.5 hover:bg-neutral-100 ${draft.flagged ? "text-orange-600" : "text-neutral-400"}`}
        >
          <Flag className={`h-4 w-4 ${draft.flagged ? "fill-orange-500" : ""}`} />
        </button>
        <button
          type="button"
          onClick={() => onChange({ hidden: !draft.hidden })}
          title={draft.hidden ? "Mostrar de novo" : "Ocultar"}
          className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600"
        >
          {draft.hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </button>
        <button
          type="button"
          disabled={!canOrder && !draft.ordered}
          onClick={() => onChange({ ordered: !draft.ordered })}
          title={!canOrder ? "Relacione com um fornecedor para marcar o pedido" : draft.ordered ? "Pedido feito — clique para desfazer" : "Marcar pedido feito"}
          aria-pressed={draft.ordered}
          className={`rounded-lg p-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
            draft.ordered ? "bg-green-600 text-white hover:bg-green-700" : "bg-orange-50 text-orange-600 hover:bg-orange-100"
          }`}
        >
          {draft.ordered ? <Check className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

/** Quantidade digitada: só vai para o servidor quando o campo perde o foco (ou Enter), não a cada tecla. */
function QuantityInput({ value, placeholder, onCommit, label }: { value: number | null; placeholder: string; onCommit: (q: number | null) => void; label: string }) {
  const shown = value === null ? "" : String(value).replace(".", ",");
  const [text, setText] = useState(shown);
  const [prev, setPrev] = useState(shown);
  // quando o valor muda por fora (ex.: finalizar compras zera), o campo acompanha
  if (prev !== shown) {
    setPrev(shown);
    setText(shown);
  }
  function commit() {
    const q = parseQuantity(text);
    if (text.trim() !== "" && q === null) {
      setText(shown);
      return;
    }
    if (q !== value) onCommit(q);
  }
  return (
    <input
      inputMode="decimal"
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      aria-label={label}
      className="w-full min-w-0 rounded-md border border-neutral-300 px-2 py-1.5 text-right text-base tabular-nums placeholder:text-neutral-300 focus:border-orange-500 focus:outline-none sm:text-sm"
    />
  );
}
