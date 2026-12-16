import { PageHeader } from "@/components/layout/page-header";
import { requireUser } from "@/lib/auth/get-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadUnitScope } from "@/lib/orders/unit-scope";
import type { OrdersContext } from "@/lib/orders/units";
import { PedidosTabs } from "@/components/orders/pedidos-tabs";
import { getTodaySendMonitor, type SendMonitorStatus } from "@/lib/orders/send-monitor";
import { formatBrDate } from "@/lib/dates";
import { WEEKDAY_LABELS, formatTime, formatDateTime } from "@/lib/format/labels";

type MonitorLabelInput = { deadlineTime: string; submittedAt: string | null; carriedOver: boolean };

const STATUS_CONFIG: Record<SendMonitorStatus, { dot: string; label: (e: MonitorLabelInput) => string; card: string }> = {
  on_time: {
    dot: "bg-green-500",
    label: (e) => `Enviado às ${formatTime(e.submittedAt!)}`,
    card: "border-neutral-200 bg-white",
  },
  late: {
    dot: "bg-violet-500",
    label: (e) => `Enviado atrasado, aguardando aprovação · ${formatDateTime(e.submittedAt!)}`,
    card: "border-violet-200 bg-violet-50",
  },
  pending: {
    dot: "bg-neutral-300",
    label: (e) => `Ainda não enviou — prazo até ${e.deadlineTime}`,
    card: "border-neutral-200 bg-white",
  },
  overdue: {
    dot: "bg-orange-400",
    label: (e) =>
      e.carriedOver
        ? `Ainda não enviou — prazo era ontem às ${e.deadlineTime}`
        : `Ainda não enviou — prazo era ${e.deadlineTime}`,
    card: "border-orange-200 bg-orange-50",
  },
};

export async function MonitorView({ ctx }: { ctx: OrdersContext }) {
  const { profile } = await requireUser();
  // Osório: quem não enviou continua na lista até a entrega, porque os pedidos a separar seguem com o último pedido dele
  const entries = await getTodaySendMonitor(await loadUnitScope(createAdminClient(), ctx), { untilDelivery: !ctx.bySector });

  const counts = {
    on_time: entries.filter((e) => e.status === "on_time").length,
    late: entries.filter((e) => e.status === "late").length,
    overdue: entries.filter((e) => e.status === "overdue").length,
  };

  // the list below the counters is only for what needs attention: stores that did not send by the
  // deadline, and late sends waiting for approval. Stores still within their deadline today are left out.
  const delayed = entries.filter((e) => e.status === "overdue" || e.status === "late");

  const entryLabel = (entry: (typeof entries)[number]) =>
    !ctx.bySector && entry.status === "overdue"
      ? entry.usingOrderFrom
        ? `Não enviou pedido novo — os pedidos a separar usam o último pedido dele, enviado em ${formatDateTime(entry.usingOrderFrom)}`
        : "Não enviou pedido novo e nunca enviou um pedido antes — fica fora dos pedidos a separar"
      : STATUS_CONFIG[entry.status].label(entry);

  return (
    <div className="space-y-4">
      <PageHeader tone={ctx.brand ?? undefined} title={ctx.title} subtitle={ctx.bySector ? "Unidade Rui Barbosa" : "Fábrica Osório de Paiva — congelados"} />

      <PedidosTabs isAdmin={profile.is_admin} basePath={ctx.basePath} dayLabel={ctx.bySector ? undefined : "Pedidos a separar"} />

      <div>
        <h2 className="text-lg font-bold text-neutral-900">Envios de hoje</h2>
        <p className="text-sm text-neutral-500">
          {ctx.bySector
            ? "Lojas cujo prazo de envio de estoque é hoje, para alguma entrega futura — mais quem ficou atrasado ontem e ainda não resolveu."
            : "Lojas cujo prazo de envio de estoque é hoje, para alguma entrega futura — mais quem ainda não enviou o pedido de uma entrega que vem aí: os pedidos a separar usam o último pedido que a loja enviou."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-neutral-200 bg-white p-3">
          <p className="text-2xl font-extrabold text-green-600">{counts.on_time}</p>
          <p className="text-xs text-neutral-500">No prazo</p>
        </div>
        <div className="rounded-lg border border-neutral-200 bg-white p-3">
          <p className="text-2xl font-extrabold text-orange-500">{counts.overdue}</p>
          <p className="text-xs text-neutral-500">Sem enviar</p>
        </div>
        <div className="rounded-lg border border-neutral-200 bg-white p-3">
          <p className="text-2xl font-extrabold text-violet-600">{counts.late}</p>
          <p className="text-xs text-neutral-500">Pedidos enviados atrasados</p>
        </div>
      </div>

      {delayed.length === 0 ? (
        <p className="text-sm text-neutral-500">
          {entries.length === 0 ? "Nenhuma loja tem prazo de envio hoje." : "Nenhuma loja com pedido atrasado."}
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {delayed.map((entry) => {
            const config = STATUS_CONFIG[entry.status];
            return (
              <div key={`${entry.storeId}:${entry.deliveryDate}`} className={`rounded-lg border px-3 py-2 ${config.card}`}>
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${config.dot}`} />
                  <span className="truncate text-sm font-semibold text-neutral-900">{entry.storeName}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-neutral-500">
                    Entrega {WEEKDAY_LABELS[entry.deliveryWeekday]}, {formatBrDate(entry.deliveryDate)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-snug text-neutral-600">{entryLabel(entry)}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
