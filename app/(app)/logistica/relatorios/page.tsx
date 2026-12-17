import Link from "next/link";
import { CalendarDays, CheckCircle2, Clock, Flag, Gauge, ListChecks, Package, Route, Store, Timer, Truck } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { DriverAvatar, driverAccent } from "@/components/logistics/driver-avatar";
import { Donut, ColumnChart, HBarList, KpiCard, Panel, type BarItem } from "@/components/logistics/report-charts";
import { addDaysISO, fortalezaDateISO, formatBrDate } from "@/lib/dates";
import { WEEKDAY_LABELS, WEEKDAY_SHORT_LABELS } from "@/lib/format/labels";
import { formatMinutes } from "@/lib/logistics/format";
import { computeReport, periodStart, type DriverMetrics } from "@/lib/logistics/metrics";
import { firstTripDate, loadReportData } from "@/lib/logistics/report-data";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PERIODS = [
  { key: "7", label: "7 dias" },
  { key: "30", label: "30 dias" },
  { key: "90", label: "90 dias" },
  { key: "all", label: "Tudo" },
] as const;
type PeriodKey = (typeof PERIODS)[number]["key"];

const COLORS = { purple: "#6b5be6", orange: "#f97316", green: "#16a34a", teal: "#0d9488", blue: "#2563eb", red: "#e11d48", amber: "#d97706", gray: "#8a8f9c" };

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]}/${month.slice(2, 4)}`;
const minutesLabel = (value: number | null) => (value === null ? "—" : formatMinutes(Math.round(value)));
const hourLabel = (minutes: number | null) =>
  minutes === null ? "—" : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(Math.round(minutes % 60)).padStart(2, "0")}`;
const rateLabel = (value: number | null) => (value === null ? "—" : `${value.toFixed(1).replace(".", ",")}/h`);
const decimal = (value: number | null) => (value === null ? "—" : value.toFixed(1).replace(".", ","));

export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const period: PeriodKey = PERIODS.some((x) => x.key === p) ? (p as PeriodKey) : "30";

  // lido pelo servidor: a tela é liberada pelo menu Logística, e quem tem o menu vê tudo (inclusive nomes das lojas)
  const admin = createAdminClient();
  const today = fortalezaDateISO();
  const from = periodStart(period, today, await firstTripDate(admin));
  const { trips, stops, drivers, vehicles } = await loadReportData(admin, from, today);
  const report = computeReport({ trips, stops, from, to: today, today });

  const lookOf = new Map([...drivers].sort((a, b) => (a.created_at < b.created_at ? -1 : 1)).map((d, i) => [d.id, i]));
  const driverName = (id: string | null) => (id ? (drivers.find((d) => d.id === id)?.name ?? "Motorista removido") : "Sem motorista");
  const vehicleName = (id: string | null) => (id ? (vehicles.find((v) => v.id === id)?.name ?? "Veículo removido") : "Sem veículo");

  const hasData = report.deliveries > 0;
  const planned = report.byDriver.reduce((sum, d) => sum + d.deliveries + d.skipped, 0);
  const pending = Math.max(0, stops.filter((s) => trips.some((t) => t.id === s.tripId)).length - report.deliveries - report.skipped);

  // lojas: as que mais demoram, as mais rápidas e as mais visitadas (só com tempo de verdade medido)
  const measuredStores = report.byStore.filter((s) => s.stay.average !== null);
  // quando há poucas lojas medidas, divide a lista ao meio para a mesma loja não aparecer nas duas
  const byStayDesc = [...measuredStores].sort((x, y) => (y.stay.average as number) - (x.stay.average as number));
  const slowCount = Math.min(6, Math.ceil(byStayDesc.length / 2));
  const slowest = byStayDesc.slice(0, slowCount);
  const fastest = byStayDesc.slice(slowCount).reverse().slice(0, 6);
  const mostVisited = [...report.byStore].sort((a, b) => b.visits - a.visits).slice(0, 6);

  const peakHour = [...report.byHour].sort((a, b) => b.arrivals - a.arrivals)[0];
  const topDriver = report.byDriver[0];
  const stayBarItems = (list: typeof slowest, color: string): BarItem[] =>
    list.map((s) => ({
      key: s.storeId,
      label: s.name,
      value: s.stay.average as number,
      display: minutesLabel(s.stay.average),
      sub: `${s.visits} ${s.visits === 1 ? "visita" : "visitas"}`,
      color,
    }));

  const weekdayOrder = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
  const weekdayData = weekdayOrder.map((w) => report.byWeekday.find((x) => x.weekday === w)!);

  return (
    <div className="space-y-6">
      {/* período */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-neutral-900">Indicadores de entrega</p>
          <p className="text-xs text-neutral-500">
            {formatBrDate(from)} a {formatBrDate(today)} · calculados com as marcações dos motoristas (chegada, conclusão e saída)
          </p>
        </div>
        <div className="flex gap-1 rounded-xl bg-neutral-100 p-1">
          {PERIODS.map((x) => (
            <Link
              key={x.key}
              href={`/logistica/relatorios?p=${x.key}`}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium",
                period === x.key ? "bg-[#6b5be6] text-white shadow-sm" : "text-neutral-600 hover:bg-white"
              )}
            >
              {x.label}
            </Link>
          ))}
        </div>
      </div>

      {!hasData ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center">
          <Truck className="mx-auto h-8 w-8 text-neutral-300" />
          <p className="mt-3 text-sm font-semibold text-neutral-700">Ainda não há entregas concluídas neste período</p>
          <p className="mt-1 text-sm text-neutral-500">Os indicadores aparecem conforme os motoristas concluem as paradas no celular.</p>
        </div>
      ) : (
        <>
          {/* indicadores principais */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            <KpiCard
              icon={<Package className="h-5 w-5" />}
              label="Entregas concluídas"
              value={String(report.deliveries)}
              hint={`${report.storeDeliveries} em lojas · ${report.daysWithTrips} ${report.daysWithTrips === 1 ? "dia" : "dias"} com rota`}
              color={COLORS.purple}
            />
            <KpiCard
              icon={<Route className="h-5 w-5" />}
              label="Viagens"
              value={String(report.trips)}
              hint={`${decimal(report.stopsPerTrip)} paradas por viagem`}
              color={COLORS.blue}
            />
            <KpiCard
              icon={<Clock className="h-5 w-5" />}
              label="Tempo médio na loja"
              value={minutesLabel(report.stay.average)}
              hint={`${report.stay.count} ${report.stay.count === 1 ? "parada medida" : "paradas medidas"}`}
              color={COLORS.orange}
            />
            <KpiCard
              icon={<Timer className="h-5 w-5" />}
              label="Deslocamento médio"
              value={minutesLabel(report.travel.average)}
              hint="entre uma loja e a próxima"
              color={COLORS.teal}
            />
            <KpiCard
              icon={<Flag className="h-5 w-5" />}
              label="Duração da viagem"
              value={minutesLabel(report.tripDuration.average)}
              hint={`${report.tripDuration.count} ${report.tripDuration.count === 1 ? "viagem medida" : "viagens medidas"}`}
              color={COLORS.amber}
            />
            <KpiCard
              icon={<CheckCircle2 className="h-5 w-5" />}
              label="Conclusão das rotas"
              value={report.completionRate === null ? "—" : `${report.completionRate}%`}
              hint={report.skipped > 0 ? `${report.skipped} ${report.skipped === 1 ? "parada pulada" : "paradas puladas"}` : "dias já encerrados"}
              color={COLORS.green}
            />
          </div>

          {/* destaques */}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {[
              {
                title: "Dia mais movimentado",
                value: report.busiestDay ? `${formatBrDate(report.busiestDay.date)} · ${report.busiestDay.deliveries} entregas` : "—",
                color: COLORS.purple,
                icon: <CalendarDays className="h-4 w-4" />,
              },
              {
                title: "Motorista com mais entregas",
                value: topDriver ? `${driverName(topDriver.driverId)} · ${topDriver.deliveries}` : "—",
                color: COLORS.blue,
                icon: <Truck className="h-4 w-4" />,
              },
              {
                title: "Loja que mais demora",
                value: slowest[0] ? `${slowest[0].name} · ${minutesLabel(slowest[0].stay.average)}` : "Sem tempos medidos",
                color: COLORS.red,
                icon: <Store className="h-4 w-4" />,
              },
              {
                title: "Horário de pico das chegadas",
                value: peakHour && peakHour.arrivals > 0 ? `${String(peakHour.hour).padStart(2, "0")}h · ${peakHour.arrivals} chegadas` : "—",
                color: COLORS.teal,
                icon: <Gauge className="h-4 w-4" />,
              },
            ].map((item) => (
              <div key={item.title} className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 py-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white" style={{ backgroundColor: item.color }}>
                  {item.icon}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{item.title}</p>
                  <p className="truncate text-sm font-bold text-neutral-900">{item.value}</p>
                </div>
              </div>
            ))}
          </div>

          {/* entregas por dia e por mês */}
          <div className="grid gap-4 xl:grid-cols-3">
            <Panel title="Entregas por dia" subtitle="Paradas concluídas em cada dia (dias sem rota aparecem vazios)" className="xl:col-span-2">
              <ColumnChart
                color={COLORS.purple}
                data={report.byDay.map((d) => ({
                  key: d.date,
                  label: formatBrDate(d.date),
                  value: d.deliveries,
                  tooltip: `${formatBrDate(d.date)} · ${d.deliveries} ${d.deliveries === 1 ? "entrega" : "entregas"} em ${d.trips} ${d.trips === 1 ? "viagem" : "viagens"}`,
                }))}
              />
            </Panel>
            <Panel title="Entregas por mês" subtitle="Total do mês dentro do período">
              <ColumnChart
                color={COLORS.orange}
                height={190}
                data={report.byMonth.map((m) => ({
                  key: m.month,
                  label: monthLabel(m.month),
                  value: m.deliveries,
                  tooltip: `${monthLabel(m.month)} · ${m.deliveries} entregas em ${m.trips} viagens`,
                }))}
              />
            </Panel>
          </div>

          {/* motoristas */}
          <Panel
            title="Produtividade por motorista"
            subtitle="Tempos em minutos; entregas por hora consideram só as viagens com saída e conclusão marcadas"
          >
            <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {report.byDriver.map((d: DriverMetrics, index) => {
                const look = d.driverId ? (lookOf.get(d.driverId) ?? null) : null;
                const accent = driverAccent(look);
                const maxDeliveries = Math.max(1, ...report.byDriver.map((x) => x.deliveries));
                return (
                  <div key={d.driverId ?? "none"} className="rounded-2xl border border-neutral-200 p-4" style={{ borderTop: `4px solid ${accent}` }}>
                    <div className="flex items-center gap-3">
                      <DriverAvatar index={look} size={52} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-base font-bold text-neutral-900">{driverName(d.driverId)}</p>
                        <p className="text-xs text-neutral-500">
                          {d.daysWorked} {d.daysWorked === 1 ? "dia" : "dias"} · {d.trips} {d.trips === 1 ? "viagem" : "viagens"} · {d.distinctStores} lojas
                        </p>
                      </div>
                      <span className="rounded-full px-2.5 py-1 text-xs font-bold text-white" style={{ backgroundColor: accent }}>
                        {index + 1}º
                      </span>
                    </div>
                    <div className="mt-3">
                      <div className="mb-1 flex justify-between text-xs text-neutral-500">
                        <span>Entregas</span>
                        <span className="font-bold text-neutral-900">{d.deliveries}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
                        <div className="h-full rounded-full" style={{ width: `${(d.deliveries / maxDeliveries) * 100}%`, backgroundColor: accent }} />
                      </div>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                      {[
                        ["Tempo na loja", minutesLabel(d.stay.average)],
                        ["Deslocamento", minutesLabel(d.travel.average)],
                        ["Duração da viagem", minutesLabel(d.tripDuration.average)],
                        ["Entregas por hora", rateLabel(d.deliveriesPerHour)],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-xl bg-neutral-50 px-3 py-2">
                          <dt className="text-[11px] text-neutral-500">{label}</dt>
                          <dd className="font-bold text-neutral-900">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    {d.skipped > 0 && <p className="mt-2 text-xs font-medium text-red-600">{d.skipped} {d.skipped === 1 ? "parada pulada" : "paradas puladas"}</p>}
                  </div>
                );
              })}
            </div>
          </Panel>

          {/* lojas */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Lojas que mais demoram" subtitle="Tempo médio entre chegar e concluir a entrega">
              <HBarList items={stayBarItems(slowest, COLORS.red)} empty="Ainda sem tempos medidos nas lojas." />
            </Panel>
            <Panel title="Lojas mais rápidas" subtitle="Menor tempo médio de entrega na loja">
              <HBarList items={stayBarItems(fastest, COLORS.green)} empty="Ainda sem tempos medidos nas lojas." />
            </Panel>
            <Panel title="Lojas mais visitadas" subtitle="Quantidade de entregas concluídas">
              <HBarList
                items={mostVisited.map((s) => ({
                  key: s.storeId,
                  label: s.name,
                  value: s.visits,
                  display: String(s.visits),
                  sub: s.averageArrivalMinutes === null ? undefined : `chega ~${hourLabel(s.averageArrivalMinutes)}`,
                  color: COLORS.blue,
                }))}
              />
            </Panel>
          </div>

          {/* horário, dia da semana e situação das paradas */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Chegadas por horário" subtitle="Em que hora do dia as entregas acontecem">
              <ColumnChart
                color={COLORS.teal}
                height={160}
                labelEvery={2}
                data={report.byHour.map((h) => ({
                  key: String(h.hour),
                  label: `${h.hour}h`,
                  value: h.arrivals,
                  tooltip: `${String(h.hour).padStart(2, "0")}h · ${h.arrivals} chegadas`,
                }))}
              />
            </Panel>
            <Panel title="Entregas por dia da semana" subtitle="Média de entregas nos dias com rota">
              <ColumnChart
                color={COLORS.amber}
                height={160}
                labelEvery={1}
                data={weekdayData.map((w) => ({
                  key: w.weekday,
                  label: WEEKDAY_SHORT_LABELS[w.weekday],
                  value: Math.round(w.average * 10) / 10,
                  tooltip: `${WEEKDAY_LABELS[w.weekday]} · ${w.deliveries} entregas em ${w.days} ${w.days === 1 ? "dia" : "dias"}`,
                  muted: w.days === 0,
                }))}
              />
            </Panel>
            <Panel title="Situação das paradas" subtitle="Tudo o que foi planejado no período">
              <Donut
                centerValue={String(planned + pending)}
                centerLabel="paradas"
                segments={[
                  { label: "Concluídas", value: report.deliveries, color: COLORS.green },
                  { label: "Puladas", value: report.skipped, color: COLORS.red },
                  { label: "Pendentes", value: pending, color: COLORS.gray },
                ]}
              />
            </Panel>
          </div>

          {/* veículos */}
          {report.byVehicle.length > 0 && (
            <Panel title="Veículos" subtitle="Entregas concluídas por veículo">
              <HBarList
                items={report.byVehicle.map((v) => ({
                  key: v.vehicleId ?? "none",
                  label: vehicleName(v.vehicleId),
                  value: v.deliveries,
                  display: String(v.deliveries),
                  sub: `${v.trips} ${v.trips === 1 ? "viagem" : "viagens"}`,
                  color: COLORS.purple,
                  leading: <ListChecks className="h-3.5 w-3.5 text-neutral-400" />,
                }))}
              />
            </Panel>
          )}

          <p className="text-xs text-neutral-400">
            Como lemos os tempos: o tempo na loja vai de &ldquo;cheguei&rdquo; a &ldquo;concluí&rdquo;; o deslocamento vai da conclusão de uma loja à chegada na próxima
            (pausas acima de 3 h não entram); a duração da viagem vai da saída à última conclusão. Quando o motorista marca chegada e conclusão quase juntas
            (menos de 1 minuto), aquele tempo não foi medido e não entra nas médias. Período de {formatBrDate(addDaysISO(from, 0))} a {formatBrDate(today)}.
          </p>
        </>
      )}
    </div>
  );
}
