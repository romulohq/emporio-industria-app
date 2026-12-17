import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Peças visuais da tela de Relatórios da Logística: sem biblioteca de gráficos, só HTML e SVG. */

export function Panel({
  title,
  subtitle,
  children,
  className,
  aside,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
  aside?: ReactNode;
}) {
  return (
    <section className={cn("rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-neutral-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-neutral-500">{subtitle}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function KpiCard({
  icon,
  label,
  value,
  hint,
  color,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  hint?: string;
  color: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: color }} />
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: color }}>
          {icon}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{label}</p>
          <p className="text-2xl font-bold leading-tight text-neutral-900">{value}</p>
        </div>
      </div>
      {hint && <p className="mt-2 text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}

export type ColumnDatum = { key: string; label: string; value: number; tooltip: string; muted?: boolean };

/** Barras verticais; com poucas colunas mostra o valor em cima, com muitas só o nome de algumas (e o resto no balão). */
export function ColumnChart({ data, color, height = 190, labelEvery }: { data: ColumnDatum[]; color: string; height?: number; labelEvery?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const step = labelEvery ?? Math.max(1, Math.ceil(data.length / 12));
  const showValues = data.length <= 16;
  return (
    <div>
      <div className="flex items-end gap-1" style={{ height }}>
        {data.map((d) => {
          const pct = (d.value / max) * 100;
          return (
            <div key={d.key} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end" title={d.tooltip}>
              {showValues && d.value > 0 && <span className="mb-1 text-center text-[11px] font-semibold text-neutral-700">{d.value}</span>}
              <div
                className="w-full rounded-t-md transition-opacity group-hover:opacity-80"
                style={{ height: `${Math.max(d.value > 0 ? 3 : 0, pct)}%`, backgroundColor: d.muted ? "#d4d4d8" : color }}
              />
              {d.value === 0 && <div className="h-0.5 w-full rounded bg-neutral-200" />}
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-1">
        {data.map((d, i) => (
          <span key={d.key} className="min-w-0 flex-1 truncate text-center text-[10px] text-neutral-500">
            {i % step === 0 ? d.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

export type BarItem = { key: string; label: string; value: number; display: string; sub?: string; color: string; leading?: ReactNode };

/** Lista de barras horizontais (ranking). A barra é proporcional ao maior valor da lista. */
export function HBarList({ items, empty }: { items: BarItem[]; empty?: string }) {
  if (items.length === 0) return <p className="py-6 text-center text-sm text-neutral-400">{empty ?? "Sem dados no período."}</p>;
  const max = Math.max(1e-9, ...items.map((i) => i.value));
  return (
    <ul className="space-y-2.5">
      {items.map((item, index) => (
        <li key={item.key}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 truncate font-medium text-neutral-800">
              <span className="w-4 shrink-0 text-right text-[11px] font-bold text-neutral-400">{index + 1}</span>
              {item.leading}
              <span className="truncate">{item.label}</span>
            </span>
            <span className="shrink-0 text-sm font-bold text-neutral-900">
              {item.display}
              {item.sub && <span className="ml-1.5 text-[11px] font-medium text-neutral-400">{item.sub}</span>}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (item.value / max) * 100)}%`, backgroundColor: item.color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export type DonutSegment = { label: string; value: number; color: string };

/** Rosca com o total no meio e a legenda ao lado. */
export function Donut({ segments, centerValue, centerLabel }: { segments: DonutSegment[]; centerValue: string; centerLabel: string }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="flex items-center gap-5">
      <svg viewBox="0 0 120 120" className="h-32 w-32 shrink-0 -rotate-90" role="img" aria-label={centerLabel}>
        <circle cx="60" cy="60" r={radius} fill="none" stroke="#f1f1f3" strokeWidth="14" />
        {total > 0 &&
          segments
            .filter((s) => s.value > 0)
            .map((s) => {
              const length = (s.value / total) * circumference;
              const circle = (
                <circle
                  key={s.label}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="14"
                  strokeDasharray={`${length} ${circumference - length}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += length;
              return circle;
            })}
        <g className="rotate-90" style={{ transformOrigin: "60px 60px" }}>
          <text x="60" y="58" textAnchor="middle" className="fill-neutral-900 text-[20px] font-bold">
            {centerValue}
          </text>
          <text x="60" y="74" textAnchor="middle" className="fill-neutral-500 text-[9px]">
            {centerLabel}
          </text>
        </g>
      </svg>
      <ul className="space-y-1.5 text-sm">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
            <span className="text-neutral-600">{s.label}</span>
            <span className="font-bold text-neutral-900">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
