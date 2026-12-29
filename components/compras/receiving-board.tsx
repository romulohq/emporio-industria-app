"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardIcon } from "@/components/ui/card";
import { AlertTriangle, ArrowUpDown, CalendarCheck, CheckCheck, PackageCheck, Pencil, Phone, Search, Truck, X, PackageX } from "lucide-react";
import { setReceivingStatus, updateReceivingItem } from "@/app/(app)/compras/materias-primas/recebimento/actions";
import { STATUS_LABEL, daysLate, dueDate, groupBySupplier, isLate, needsDecision, receivedDifference, receivingStats, withNewQuantity, type ReceivingItem } from "@/lib/compras/purchases";
import { parseQuantity } from "@/lib/compras/stock-materials";
import type { PurchaseTimeline } from "@/lib/compras/purchase-timeline";
import { DecisionModal } from "@/components/compras/decision-modal";
import { formatDateTime } from "@/lib/format/labels";
import type { PurchaseStatus } from "@/lib/types/database.types";

export type SupplierInfo = { id: string; contact: string; phone: string };

const fmt = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const dayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const qtyLabel = (q: number | null, unit: string | null) => (q === null ? "—" : `${fmt(q)}${unit ? ` ${unit}` : ""}`);

/** "main" = lista principal: tudo o que ainda não foi recebido (o que chega some daqui e passa a aparecer só em "Recebidos"). */
type Filter = "main" | "aguardando" | "late" | "faltou" | "recebido";

/** Os quatro cards do topo: clicar em um abre a lista dos itens que ele está contando. */
type CardKey = "recebido" | "aguardando" | "faltou" | "late";
const CARD_TITLE: Record<CardKey, string> = { recebido: "Recebidos", aguardando: "Aguardando", faltou: "Itens em falta", late: "Atrasos" };

const STATUS_STYLE: Record<PurchaseStatus, string> = {
  aguardando: "border-neutral-300 bg-neutral-100 text-neutral-600",
  recebido: "border-green-300 bg-green-50 text-green-800",
  faltou: "border-red-300 bg-red-50 text-red-700",
};

/**
 * Recebimento em tempo real: o que foi comprado, agrupado por fornecedor, para marcar se chegou, se faltou ou se
 * ainda está aguardando — com um monitor de atrasos e faltas no topo.
 */
export function ReceivingBoard({
  items,
  suppliers,
  today,
  date,
  canEditQuantity,
  timelines,
}: {
  items: ReceivingItem[];
  /** quando a compra foi iniciada e enviada para o recebimento */
  timelines: PurchaseTimeline[];
  suppliers: SupplierInfo[];
  today: string;
  date: string | null;
  /** só algumas pessoas alteram a quantidade do pedido */
  canEditQuantity: boolean;
}) {
  const router = useRouter();
  // cópia local para a tela mudar na hora; quando chegam dados novos do servidor, ela é refeita a partir deles
  const [local, setLocal] = useState(items);
  const [prevItems, setPrevItems] = useState(items);
  if (prevItems !== items) {
    setPrevItems(items);
    setLocal(items);
  }
  const [filter, setFilter] = useState<Filter>("main");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ReceivingItem | null>(null);
  const [deciding, setDeciding] = useState<ReceivingItem | null>(null);
  const [openCard, setOpenCard] = useState<CardKey | null>(null);

  const infoOf = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);
  const stats = useMemo(() => receivingStats(local, today), [local, today]);
  // a porcentagem é do pedido atual: só volta a zero quando começa um novo pedido no Relatório de compras
  const order = useMemo(() => receivingStats(local.filter((i) => i.currentOrder), today), [local, today]);
  const orderPercent = order.total === 0 ? 0 : Math.floor((order.recebido / order.total) * 100);

  // os mesmos itens que o número de cada card conta
  const cardItems = (card: CardKey) =>
    local.filter((i) => (card === "late" ? isLate(i, today) : card === "recebido" ? i.status === "recebido" && i.currentOrder : i.status === card));

  const needle = fold(query.trim());
  const visible = useMemo(
    () =>
      local.filter((i) => {
        if (filter === "main") {
          if (i.status === "recebido") return false;
        } else if (filter === "late" ? !isLate(i, today) : i.status !== filter) return false;
        return !needle || fold(`${i.name} ${i.supplierName}`).includes(needle);
      }),
    [local, filter, needle, today]
  );
  const groups = useMemo(() => {
    const list = groupBySupplier(visible).map((g) => ({
      ...g,
      // a ordem não depende da situação: marcar recebido/aguardando não muda o item de lugar
      items: [...g.items].sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate) || a.position - b.position || a.id.localeCompare(b.id)),
    }));
    return list.sort((a, b) => a.supplierName.localeCompare(b.supplierName, "pt-BR"));
  }, [visible]);

  // andamento de cada fornecedor considera todos os itens dele, mesmo os recebidos que saíram da lista principal
  const progressBySupplier = useMemo(() => {
    const map = new Map<string, { done: number; total: number }>();
    for (const i of local) {
      const key = i.supplierId ?? i.supplierName;
      const cur = map.get(key) ?? { done: 0, total: 0 };
      cur.total += 1;
      if (i.status !== "aguardando") cur.done += 1;
      map.set(key, cur);
    }
    return map;
  }, [local]);

  async function setStatus(ids: string[], status: PurchaseStatus) {
    const before = local;
    const stamp = status === "aguardando" ? null : new Date().toISOString();
    setLocal(local.map((i) => (ids.includes(i.id) ? { ...i, status, receivedAt: stamp, receivedQuantity: status === "recebido" ? i.receivedQuantity : null } : i)));
    setError(null);
    try {
      const result = ids.length === 1 ? await updateReceivingItem({ id: ids[0], status }) : await setReceivingStatus({ ids, status });
      if (result.error) throw new Error(result.error);
    } catch (e) {
      setLocal(before);
      setError(e instanceof Error && e.message ? e.message : "Sem conexão: a alteração não foi salva.");
    }
  }

  const chip = (key: Filter, label: string, n: number, tone?: "red") => (
    <button
      key={key}
      type="button"
      onClick={() => setFilter(key)}
      className={`rounded-full border px-3 py-1 text-sm transition-colors ${
        filter === key
          ? tone === "red"
            ? "border-red-400 bg-red-50 font-semibold text-red-700"
            : "border-orange-500 bg-orange-50 font-semibold text-orange-700"
          : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
      }`}
    >
      {label} <span className="tabular-nums text-neutral-400">{n}</span>
    </button>
  );

  return (
    <div className="space-y-4">
      {/* monitor: cards pequenos no mesmo estilo da Produtividade (ícone suave, rótulo discreto, número em destaque) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi onClick={() => setOpenCard("recebido")} label="Recebidos" value={order.recebido} tone="green" icon={<PackageCheck className="h-[18px] w-[18px]" />} hint={`${orderPercent}% do pedido`} />
        <Kpi onClick={() => setOpenCard("aguardando")} label="Aguardando" value={stats.aguardando} tone="orange" icon={<Truck className="h-[18px] w-[18px]" />} hint={stats.dueToday > 0 ? `${stats.dueToday} chega${stats.dueToday > 1 ? "m" : ""} hoje` : "no prazo"} />
        <Kpi
          onClick={() => setOpenCard("faltou")}
          label="Itens em falta"
          value={stats.faltou}
          tone="red"
          icon={<PackageX className="h-[18px] w-[18px]" />}
          alert={stats.faltou > 0}
          hint={stats.faltou === 1 ? "item não chegou" : "itens não chegaram"}
        />
        <Kpi
          onClick={() => setOpenCard("late")}
          label="Atrasos"
          value={stats.late}
          tone="red"
          icon={<AlertTriangle className="h-[18px] w-[18px]" />}
          alert={stats.late > 0}
          hint={stats.late === 1 ? "produto atrasado" : "produtos atrasados"}
        />
      </div>

      <div>
        {/* só a porcentagem do que já chegou; o que falta receber é o resto da barra */}
        <div
          className="h-2.5 overflow-hidden rounded-full bg-neutral-200"
          role="progressbar"
          aria-label="Itens já recebidos"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={orderPercent}
        >
          <div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${orderPercent}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-neutral-600">
          <span className="font-semibold tabular-nums text-neutral-800">{orderPercent}%</span> recebido
          {order.total === 0 ? (
            <> · {date ? "nenhuma compra nesta data" : "o pedido novo ainda não foi finalizado"}</>
          ) : (
            <>
              {" "}
              · {order.recebido} de {order.total} itens {date ? "desta data" : "do pedido atual"}
              {order.aguardando > 0 && (
                <>
                  {" "}
                  · faltam receber <span className="font-semibold tabular-nums text-neutral-800">{order.aguardando}</span>
                </>
              )}
            </>
          )}
        </p>
      </div>

      {timelines.map((t, index) => (
        <PurchaseDates key={t.startedAt ?? index} timeline={t} />
      ))}

      {/* filtros */}
      <div className="flex flex-wrap items-center gap-2">
        {chip("main", "Lista principal", stats.total - stats.recebido)}
        {chip("aguardando", "Aguardando", stats.aguardando)}
        {chip("late", "Em atraso", stats.late, "red")}
        {chip("faltou", "Faltaram", stats.faltou)}
        {chip("recebido", "Recebidos", stats.recebido)}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pesquisar item ou fornecedor"
              className="w-56 rounded-lg border border-neutral-300 py-1.5 pl-8 pr-2 text-base focus:border-orange-500 focus:outline-none sm:text-sm"
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm text-neutral-600">
            Compras de
            <input
              type="date"
              value={date ?? ""}
              onChange={(e) => router.push(e.target.value ? `/compras/materias-primas/recebimento?data=${e.target.value}` : "/compras/materias-primas/recebimento")}
              className="rounded-lg border border-neutral-300 px-2 py-1.5 text-base sm:text-sm"
            />
          </label>
          {date && (
            <button type="button" onClick={() => router.push("/compras/materias-primas/recebimento")} className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-50">
              Ver em aberto
            </button>
          )}
        </div>
      </div>

      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {local.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 bg-white p-8 text-center text-sm text-neutral-500">
          {date ? "Nenhuma compra finalizada nesta data." : "Nada para receber agora. Quando as compras forem finalizadas no Relatório de compras, os itens aparecem aqui."}
        </p>
      ) : groups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 bg-white p-6 text-center text-sm text-neutral-500">
          {filter === "main" && !needle ? "Tudo recebido por aqui. Os itens que chegaram ficam no filtro “Recebidos”." : "Nenhum item neste filtro."}
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
          {groups.map((g) => {
            const info = g.supplierId ? infoOf.get(g.supplierId) : undefined;
            const pendingIds = g.items.filter((i) => i.status === "aguardando").map((i) => i.id);
            const prog = progressBySupplier.get(g.supplierId ?? g.supplierName) ?? { done: 0, total: g.items.length };
            const lateCount = g.items.filter((i) => isLate(i, today)).length;
            return (
              <section key={g.supplierId ?? g.supplierName} className="border-b border-neutral-200 last:border-b-0">
                <header className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 border-b px-3 py-1 ${lateCount > 0 ? "border-red-200 bg-red-50" : "border-neutral-200 bg-neutral-100"}`}>
                  <div className="flex min-w-0 flex-1 items-baseline gap-x-3">
                    <h3 className="truncate text-[13px] font-bold uppercase tracking-wide text-neutral-800">{g.supplierName}</h3>
                    {info && (info.contact || info.phone) && (
                      <p className="flex shrink-0 items-center gap-1 text-[11px] text-neutral-500 max-sm:hidden">
                        <Phone className="h-3 w-3" />
                        {[info.contact, info.phone].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                  {lateCount > 0 && <span className="rounded-full bg-red-100 px-2 py-px text-[11px] font-semibold text-red-700">{lateCount} em atraso</span>}
                  <span className="text-[11px] tabular-nums text-neutral-500">
                    {prog.done}/{prog.total}
                  </span>
                  {pendingIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setStatus(pendingIds, "recebido")}
                      title="Marcar como recebidos todos os itens aguardando deste fornecedor"
                      className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2 py-0.5 text-[11px] font-medium text-neutral-600 hover:border-neutral-400 hover:text-neutral-900"
                    >
                      <CheckCheck className="h-3 w-3" />
                      Receber tudo
                    </button>
                  )}
                </header>
                <ul>
                  {g.items.map((i) => {
                    const late = daysLate(i, today);
                    const diff = receivedDifference(i);
                    return (
                      <li
                        key={i.id}
                        className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-neutral-100 px-3 py-[3px] last:border-b-0 hover:bg-neutral-50/70 md:grid md:grid-cols-[minmax(0,1.5fr)_5.5rem_minmax(0,1.5fr)_auto_auto] ${late > 0 ? "bg-red-50/40 hover:bg-red-50/60" : ""}`}
                      >
                        <div className="flex min-w-0 flex-1 items-baseline gap-x-2 md:flex-none">
                          <p className="truncate text-[13px] font-medium leading-5 text-neutral-900" title={i.name}>
                            {i.name}
                          </p>
                          <p className="flex shrink-0 items-center gap-x-2 text-[11px] leading-5 text-neutral-500">
                            {!date && !i.currentOrder && (
                              <span className="rounded bg-violet-100 px-1.5 font-semibold text-violet-800" title="Item de um pedido anterior que ainda está aqui">
                                pedido de {dayLabel(i.purchaseDate)}
                              </span>
                            )}
                            {i.previousCycle && i.status !== "recebido" && (
                              <button
                                type="button"
                                onClick={() => setDeciding(i)}
                                className={
                                  needsDecision(i, today)
                                    ? "rounded bg-red-600 px-1.5 font-semibold text-white hover:bg-red-700"
                                    : "font-medium text-violet-800 underline decoration-dotted underline-offset-2 hover:text-violet-950"
                                }
                              >
                                {needsDecision(i, today) ? (i.status === "faltou" ? "Não chegou: o que fazer?" : "Prazo vencido: o que fazer?") : "Cancelar ou refazer"}
                              </button>
                            )}
                            {diff && (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 font-semibold text-amber-800" title="Veio uma quantidade diferente do pedido original">
                                <AlertTriangle className="h-3 w-3" />
                                veio {qtyLabel(diff.received, i.unit)} (pedido original {qtyLabel(diff.original, i.unit)})
                              </span>
                            )}
                            {i.status === "aguardando" && (
                              <span className={late > 0 ? "font-semibold text-red-600" : ""}>
                                {late > 0 ? `${late} ${late === 1 ? "dia" : "dias"} de atraso · previsto ${dayLabel(dueDate(i))}` : `previsto ${dayLabel(dueDate(i))}`}
                              </span>
                            )}
                          </p>
                        </div>
                        <p className="text-[13px] tabular-nums max-md:order-2 md:text-right" title="Quantidade pedida">
                          {i.quantityChanged && (
                            <button
                              type="button"
                              onClick={() => setEditing(i)}
                              title={`Quantidade alterada. Pedido original: ${qtyLabel(i.originalQuantity ?? null, i.unit)}`}
                              aria-label={`Quantidade alterada de ${i.name}. Pedido original: ${qtyLabel(i.originalQuantity ?? null, i.unit)}`}
                              className="mr-1 inline-flex h-4 w-4 items-center justify-center rounded bg-amber-100 align-[-3px] text-amber-800 hover:bg-amber-200"
                            >
                              <ArrowUpDown className="h-3 w-3" />
                            </button>
                          )}
                          {i.quantity === null ? (
                            <span className="text-xs text-neutral-400">sem quantidade</span>
                          ) : (
                            <>
                              <span className="font-semibold text-neutral-900">{fmt(i.quantity)}</span>
                              <span className="ml-1 text-neutral-500">{i.unit ?? ""}</span>
                            </>
                          )}
                        </p>
                        <NoteInput
                          item={i}
                          onSaved={(note) => setLocal((cur) => cur.map((x) => (x.id === i.id ? { ...x, note } : x)))}
                          onError={setError}
                        />
                        <select
                          value={i.status}
                          onChange={(e) => setStatus([i.id], e.target.value as PurchaseStatus)}
                          aria-label={`Situação de ${i.name}`}
                          className={`h-6 rounded-md border px-1.5 text-base font-medium sm:text-xs ${STATUS_STYLE[i.status]}`}
                        >
                          {(Object.keys(STATUS_LABEL) as PurchaseStatus[]).map((s) => (
                            <option key={s} value={s}>
                              {STATUS_LABEL[s]}
                            </option>
                          ))}
                        </select>
                        <button type="button" onClick={() => setEditing(i)} title={canEditQuantity ? "Editar: quantidade do pedido, quantidade recebida e previsão" : "Editar: quantidade recebida e previsão"} className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {openCard && <CardList title={CARD_TITLE[openCard]} items={cardItems(openCard)} today={today} onClose={() => setOpenCard(null)} />}

      {deciding && (
        <DecisionModal
          key={deciding.id}
          item={deciding}
          today={today}
          onClose={() => setDeciding(null)}
          onSaved={() => {
            setDeciding(null);
            router.refresh();
          }}
        />
      )}

      {editing && (
        <ItemModal
          key={editing.id}
          item={editing}
          canEditQuantity={canEditQuantity}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setLocal((cur) => cur.map((i) => (i.id === next.id ? next : i)));
            setEditing(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** "Compra iniciada em … · concluída e enviada ao recebimento em …" */
function PurchaseDates({ timeline }: { timeline: PurchaseTimeline }) {
  const [first, ...more] = timeline.sent;
  const last = more.at(-1);
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-sm text-neutral-600">
      <CalendarCheck className="h-4 w-4 text-orange-600" />
      {timeline.startedAt && (
        <span>
          Compra iniciada em: <strong className="font-semibold tabular-nums text-neutral-900">{formatDateTime(timeline.startedAt)}</strong>
          {timeline.startedBy ? ` por ${timeline.startedBy}` : ""}
        </span>
      )}
      {first ? (
        <span>
          Concluída e enviada ao recebimento: <strong className="font-semibold tabular-nums text-neutral-900">{formatDateTime(first.finalizedAt)}</strong>
          {first.by ? ` por ${first.by}` : ""}
        </span>
      ) : (
        <span className="font-medium text-orange-700">Ainda não concluída</span>
      )}
      {last && (
        <span className="text-neutral-500" title={more.map((m) => formatDateTime(m.finalizedAt)).join(" · ")}>
          + {more.length} {more.length === 1 ? "inclusão" : "inclusões"}, a última em <span className="tabular-nums">{formatDateTime(last.finalizedAt)}</span>
        </span>
      )}
    </p>
  );
}

/** Observação do item, escrita ali mesmo na linha: salva ao sair do campo (ou Enter) e acompanha mudanças feitas por outras pessoas. */
function NoteInput({ item, onSaved, onError }: { item: ReceivingItem; onSaved: (note: string | null) => void; onError: (message: string | null) => void }) {
  const saved = item.note ?? "";
  const [text, setText] = useState(saved);
  const [prev, setPrev] = useState(saved);
  const [focused, setFocused] = useState(false);
  // dado novo do servidor (outra pessoa escreveu): o campo acompanha, menos enquanto esta pessoa está digitando
  if (prev !== saved) {
    setPrev(saved);
    if (!focused) setText(saved);
  }
  async function commit() {
    setFocused(false);
    const value = text.trim();
    if (value === saved) return;
    onError(null);
    try {
      const result = await updateReceivingItem({ id: item.id, note: value || null });
      if (result.error) throw new Error(result.error);
      onSaved(value || null);
    } catch (e) {
      setText(saved);
      onError(e instanceof Error && e.message ? e.message : "Sem conexão: a observação não foi salva.");
    }
  }
  return (
    <input
      value={text}
      maxLength={300}
      onFocus={() => setFocused(true)}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      placeholder="Observação…"
      aria-label={`Observação de ${item.name}`}
      className="h-6 w-full min-w-0 rounded-md border border-transparent bg-neutral-50 px-2 text-base placeholder:text-neutral-300 hover:border-neutral-200 focus:border-orange-400 focus:bg-white focus:outline-none sm:text-xs max-md:order-last max-md:basis-full"
    />
  );
}


function Kpi({
  label,
  value,
  hint,
  icon,
  tone,
  alert,
  onClick,
}: {
  onClick: () => void;
  label: string;
  value: number;
  hint: string;
  icon: React.ReactNode;
  tone: "red" | "orange" | "green";
  /** destaca o número em vermelho (só quando há atraso) */
  alert?: boolean;
}) {
  return (
    <div className="relative">
    <Card className="h-full">
      <div className="flex items-center gap-3 px-4 py-3">
        <CardIcon tone={tone}>{icon}</CardIcon>
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">{label}</p>
          <p className={`text-2xl font-bold tabular-nums leading-tight ${alert ? "text-red-600" : "text-neutral-900"}`}>{value}</p>
          <p className="text-xs text-neutral-500">{hint}</p>
        </div>
      </div>
    </Card>
    <button type="button" onClick={onClick} aria-label={`Ver a lista: ${label}`} title="Ver os itens" className="absolute inset-0 rounded-2xl transition-colors hover:bg-neutral-900/[0.03] focus-visible:ring-2 focus-visible:ring-orange-400" />
    </div>
  );
}

/** Lista dos itens de um card, por fornecedor. */
function CardList({ title, items, today, onClose }: { title: string; items: ReceivingItem[]; today: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const detail = (i: ReceivingItem) => {
    if (i.status === "recebido") return i.receivedAt ? `recebido em ${formatDateTime(i.receivedAt)}` : "recebido";
    if (i.status === "faltou") return "não chegou";
    const late = daysLate(i, today);
    return late > 0 ? `${late} ${late === 1 ? "dia" : "dias"} de atraso · previsto ${dayLabel(dueDate(i))}` : `previsto ${dayLabel(dueDate(i))}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-5 py-3">
          <h3 className="text-lg font-semibold text-neutral-900">
            {title} <span className="tabular-nums text-neutral-400">{items.length}</span>
          </h3>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>
        {items.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-neutral-500">Nada aqui</p>
        ) : (
          <div className="overflow-y-auto">
            {groupBySupplier(items).map((g) => (
              <section key={g.supplierId ?? g.supplierName}>
                <h4 className="bg-neutral-100 px-5 py-1 text-xs font-bold uppercase tracking-wide text-neutral-700">{g.supplierName}</h4>
                <ul>
                  {g.items.map((i) => {
                    const diff = receivedDifference(i);
                    return (
                      <li key={i.id} className="flex items-baseline justify-between gap-3 border-b border-neutral-100 px-5 py-1.5 text-sm">
                        <div className="min-w-0">
                          <p className="font-medium text-neutral-900">{i.name}</p>
                          <p className={`text-xs ${daysLate(i, today) > 0 ? "font-semibold text-red-600" : "text-neutral-500"}`}>
                            {detail(i)}
                            {i.note ? ` · ${i.note}` : ""}
                          </p>
                          {diff && (
                            <p className="text-xs font-semibold text-amber-800">
                              veio {qtyLabel(diff.received, i.unit)} (pedido original {qtyLabel(diff.original, i.unit)})
                            </p>
                          )}
                        </div>
                        <p className="shrink-0 tabular-nums text-neutral-700">{qtyLabel(i.quantity, i.unit)}</p>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Edição de um item: quantidade do pedido, situação (menu suspenso), quantidade que chegou, nova previsão e observação. */
function ItemModal({
  item,
  canEditQuantity,
  onClose,
  onSaved,
}: {
  item: ReceivingItem;
  canEditQuantity: boolean;
  onClose: () => void;
  onSaved: (next: ReceivingItem) => void;
}) {
  const [status, setStatus] = useState<PurchaseStatus>(item.status);
  const [ordered, setOrdered] = useState(item.quantity === null ? "" : String(item.quantity).replace(".", ","));
  const [qty, setQty] = useState(item.receivedQuantity === null ? "" : String(item.receivedQuantity).replace(".", ","));
  const [expected, setExpected] = useState(item.expectedDate ?? "");
  const [note, setNote] = useState(item.note ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const received = status === "recebido" ? (qty.trim() === "" ? null : parseQuantity(qty)) : null;
    if (status === "recebido" && qty.trim() !== "" && received === null) {
      setError("Quantidade recebida inválida.");
      return;
    }
    const newQuantity = ordered.trim() === "" ? null : parseQuantity(ordered);
    if (newQuantity === null && (ordered.trim() !== "" || item.quantity !== null)) {
      setError("Informe a quantidade do pedido.");
      return;
    }
    setSaving(true);
    setError(null);
    // só manda a situação quando ela mudou: mexer na quantidade de um item já recebido não troca o dia do recebimento
    const statusChanged = status !== item.status;
    const result = await updateReceivingItem({
      id: item.id,
      ...(statusChanged ? { status } : {}),
      ...(newQuantity !== null && newQuantity !== item.quantity ? { quantity: newQuantity } : {}),
      received_quantity: received,
      expected_date: expected || null,
      note: note.trim() || null,
    });
    setSaving(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    onSaved({
      ...withNewQuantity(item, newQuantity),
      status,
      receivedQuantity: received,
      expectedDate: expected || null,
      note: note.trim() || null,
      receivedAt: status === "aguardando" ? null : statusChanged ? new Date().toISOString() : item.receivedAt,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={`Detalhes de ${item.name}`}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-neutral-900">{item.name}</h3>
            <p className="text-sm text-neutral-500">
              {item.supplierName} · pedido de {qtyLabel(item.quantity, item.unit)}
              {item.quantityChanged && <span className="font-medium text-amber-700"> · pedido original {qtyLabel(item.originalQuantity ?? null, item.unit)}</span>}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-neutral-700">Quantidade do pedido {item.unit ? `(${item.unit})` : ""}</span>
            <input
              inputMode="decimal"
              value={ordered}
              onChange={(e) => setOrdered(e.target.value)}
              disabled={!canEditQuantity}
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-base tabular-nums disabled:bg-neutral-100 disabled:text-neutral-500 sm:text-sm"
            />
            <span className="mt-1 block text-xs text-neutral-500">
              {canEditQuantity ? "Se mudar, o item fica marcado como alterado e o pedido original continua guardado." : "Só quem tem permissão altera a quantidade do pedido."}
            </span>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-neutral-700">Situação</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as PurchaseStatus)} className={`w-full rounded-lg border px-3 py-2 text-base font-medium sm:text-sm ${STATUS_STYLE[status]}`}>
              {(Object.keys(STATUS_LABEL) as PurchaseStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          {status === "recebido" && (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-neutral-700">Quantidade que chegou {item.unit ? `(${item.unit})` : ""}</span>
              <input
                inputMode="decimal"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder={ordered.trim() !== "" ? `${ordered.trim()} (igual ao pedido)` : "Opcional"}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-base tabular-nums sm:text-sm"
              />
            </label>
          )}
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-neutral-700">Previsão de entrega</span>
            <input type="date" value={expected} onChange={(e) => setExpected(e.target.value)} className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-base sm:text-sm" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-neutral-700">Observação</span>
            <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: chegou só metade, entrega amanhã" className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-base sm:text-sm" />
          </label>
        </div>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
            Cancelar
          </button>
          <button type="button" onClick={save} disabled={saving} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60">
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
