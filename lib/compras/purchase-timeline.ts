export type TimelineCycle = { startedAt: string; startedBy: string | null; legacy: boolean };
export type TimelineBatch = { finalizedAt: string; by: string | null };

/** Uma compra: quando foi iniciada e cada envio dela para o Recebimento em tempo real. */
export type PurchaseTimeline = { startedAt: string | null; startedBy: string | null; sent: TimelineBatch[] };

/** Junta cada envio ao "Novo pedido de compras" que o iniciou (o último começado antes dele). */
export function purchaseTimelines(cycles: TimelineCycle[], batches: TimelineBatch[]): PurchaseTimeline[] {
  const time = (iso: string) => new Date(iso).getTime();
  const ordered = [...cycles].sort((a, b) => time(a.startedAt) - time(b.startedAt));
  const byStart = new Map<string, PurchaseTimeline>();
  for (const batch of [...batches].sort((a, b) => time(a.finalizedAt) - time(b.finalizedAt))) {
    const cycle = ordered.filter((c) => time(c.startedAt) <= time(batch.finalizedAt)).at(-1);
    // ciclo antigo (de antes do "Novo pedido") não tem data de início de verdade
    const known = cycle && !cycle.legacy ? cycle : null;
    const key = known?.startedAt ?? "";
    const line = byStart.get(key) ?? { startedAt: known?.startedAt ?? null, startedBy: known?.startedBy ?? null, sent: [] };
    line.sent.push(batch);
    byStart.set(key, line);
  }
  return [...byStart.values()];
}
