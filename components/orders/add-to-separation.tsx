"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, PlusCircle } from "lucide-react";
import { addSubmissionToSeparation, listStoreSubmissions } from "@/app/(app)/pedidos/dia/actions";
import { formatBrDate, weekdayOfISODate } from "@/lib/dates";
import { WEEKDAY_LABELS, formatDateTime } from "@/lib/format/labels";
import type { StoreSubmission } from "@/lib/orders/store-submissions";

const dayLabel = (date: string) => `${WEEKDAY_LABELS[weekdayOfISODate(date)]}, ${formatBrDate(date)}`;

const FIELD = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 disabled:opacity-60";
const OTHER = "outra";

/**
 * Histórico de pedidos (Osório): coloca o estoque enviado por uma loja na ordem de separação de hoje, de uma ordem
 * que já está aberta ou de uma data programada, mesmo que não seja o dia de rota dela.
 */
export function AddToSeparation({
  stores,
  openDates,
  today,
  brand,
  dayPath,
}: {
  stores: { id: string; name: string; hasRoute: boolean }[];
  openDates: string[];
  today: string;
  brand?: string;
  dayPath: string;
}) {
  const router = useRouter();
  const [storeId, setStoreId] = useState("");
  const [submissions, setSubmissions] = useState<StoreSubmission[] | null>(null);
  const [storeDates, setStoreDates] = useState<string[]>([]);
  const [submissionId, setSubmissionId] = useState("");
  const [choice, setChoice] = useState(today);
  const [otherDate, setOtherDate] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [loading, startLoading] = useTransition();
  const [adding, startAdding] = useTransition();
  // a loja pode ser trocada antes de a lista anterior chegar
  const asked = useRef("");

  const store = stores.find((s) => s.id === storeId);
  const submission = submissions?.find((s) => s.submissionId === submissionId);
  const dates = [today, ...openDates.filter((d) => d !== today)];
  const date = choice === OTHER ? otherDate : choice;
  const ready = !!store && !!submission && submission.toSeparate > 0 && date >= today && !adding;

  function load(id: string) {
    asked.current = id;
    startLoading(async () => {
      const response = await listStoreSubmissions(id, brand);
      if (asked.current !== id) return;
      if (response.error) setMessage({ kind: "error", text: response.error });
      setSubmissions(response.submissions ?? []);
      setStoreDates(response.storeDates ?? []);
      setSubmissionId(response.submissions?.[0]?.submissionId ?? "");
    });
  }

  function chooseStore(id: string) {
    setStoreId(id);
    setSubmissions(null);
    setStoreDates([]);
    setSubmissionId("");
    setMessage(null);
    if (id) load(id);
    else asked.current = "";
  }

  function add() {
    if (!store || !submission || !date) return;
    const notes = ["Entram só as quantidades dessa loja (o que falta para o estoque mínimo). As outras lojas não mudam."];
    if (storeDates.includes(date)) notes.push("A loja já está nessa ordem: nos produtos deste envio, a quantidade nova substitui a que está lá.");
    if (store.hasRoute && submission.deliveryDate !== date) {
      notes.push("Se a loja não mandar outro estoque, a próxima entrega da rota dela pode repetir estas quantidades.");
    }
    if (!window.confirm(`Adicionar o pedido de ${store.name}, enviado em ${formatDateTime(submission.sentAt)}, na separação de ${dayLabel(date)}?\n\n${notes.join("\n\n")}`)) return;

    setMessage(null);
    startAdding(async () => {
      const response = await addSubmissionToSeparation(store.id, submission.submissionId, date, brand);
      if (response.error || !response.result) {
        setMessage({ kind: "error", text: response.error ?? "Não foi possível adicionar." });
        return;
      }
      const { products, skippedCookChill } = response.result;
      const skipped = skippedCookChill
        ? ` ${skippedCookChill} ${skippedCookChill === 1 ? "proteína ficou" : "proteínas ficaram"} de fora: essa entrega da rota não tem Cook & Chill.`
        : "";
      setMessage({
        kind: "ok",
        text:
          (products === 0
            ? "Nada foi adicionado."
            : `Adicionado: ${products} ${products === 1 ? "produto" : "produtos"} de ${store.name} na separação de ${dayLabel(date)}.`) + skipped,
      });
      load(store.id);
      router.refresh();
    });
  }

  return (
    <details className="group rounded-2xl border border-orange-200 bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-3">
          <PlusCircle className="h-5 w-5 shrink-0 text-orange-600" />
          <span>
            <span className="block font-semibold text-neutral-900">Adicionar pedido de uma loja à separação</span>
            <span className="block text-xs text-neutral-600">Para hoje ou para uma data programada, mesmo fora do dia da rota.</span>
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-neutral-400 transition-transform group-open:rotate-90" />
      </summary>

      <div className="space-y-4 border-t border-orange-100 p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <label className="space-y-1 text-xs font-semibold text-neutral-700">
            <span>Loja</span>
            <select value={storeId} onChange={(e) => chooseStore(e.target.value)} disabled={adding} className={FIELD}>
              <option value="">Escolha a loja</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-semibold text-neutral-700">
            <span>Estoque enviado</span>
            <select value={submissionId} onChange={(e) => setSubmissionId(e.target.value)} disabled={!submissions?.length || adding} className={FIELD}>
              {!submissions?.length && (
                <option value="">{!storeId ? "Escolha a loja primeiro" : loading ? "Carregando..." : "Esta loja ainda não enviou estoque"}</option>
              )}
              {submissions?.map((s) => (
                <option key={s.submissionId} value={s.submissionId}>
                  {formatDateTime(s.sentAt)} · {s.toSeparate === 0 ? "nada a separar" : `${s.toSeparate} ${s.toSeparate === 1 ? "item" : "itens"} a separar`}
                </option>
              ))}
            </select>
          </label>
        </div>

        {submission && (
          <p className="text-xs text-neutral-600">
            {submission.deliveryDate ? `Enviado para a entrega de ${dayLabel(submission.deliveryDate)}.` : "Enviado sem data de entrega (loja sem dia de rota)."}
            {submission.usedIn.length > 0 && (
              <span className="font-semibold text-orange-700"> Já está na separação de {submission.usedIn.map(dayLabel).join(" e ")}.</span>
            )}
          </p>
        )}

        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-neutral-700">Colocar na ordem de</legend>
          <div className="flex flex-wrap items-center gap-2">
            {[...dates, OTHER].map((value) => (
              <label
                key={value}
                className="cursor-pointer rounded-full border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-800 has-[:checked]:border-orange-600 has-[:checked]:bg-orange-600 has-[:checked]:text-white"
              >
                <input type="radio" name="ordem" value={value} checked={choice === value} onChange={() => setChoice(value)} className="sr-only" />
                {value === OTHER ? "Outra data" : value === today ? `Hoje (${dayLabel(value)})` : dayLabel(value)}
              </label>
            ))}
            {choice === OTHER && (
              <input
                type="date"
                min={today}
                value={otherDate}
                onChange={(e) => setOtherDate(e.target.value)}
                aria-label="Data programada"
                className="rounded-lg border border-neutral-300 px-2 py-1.5 text-xs text-neutral-900"
              />
            )}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={add}
            disabled={!ready}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
          >
            <PlusCircle className="h-4 w-4" />
            {adding ? "Adicionando..." : "Adicionar à separação"}
          </button>
          {message && (
            <p role="status" className={`text-sm ${message.kind === "ok" ? "text-green-700" : "text-red-600"}`}>
              {message.text}{" "}
              {message.kind === "ok" && (
                <Link href={dayPath} className="font-semibold underline">
                  Ver pedidos a separar
                </Link>
              )}
            </p>
          )}
        </div>
      </div>
    </details>
  );
}
