/** Resumo dos envios de uma loja, para escolher qual entra numa ordem de separação. */

export type StoreSubmission = {
  submissionId: string;
  sentAt: string;
  /** entrega para a qual a loja enviou (null: loja sem dia de rota) */
  deliveryDate: string | null;
  /** produtos abaixo do mínimo, ou seja, o que entraria na ordem */
  toSeparate: number;
  /** datas de ordens ainda abertas que já usam este envio */
  usedIn: string[];
};

type ReportRow = {
  id: string;
  submission_id: string;
  created_at: string;
  delivery_date: string | null;
  product_id: string;
  quantity_reported: number;
};

/**
 * `rows` vem do mais recente para o mais antigo; `truncated` avisa que a leitura parou no limite, e então o envio mais
 * antigo pode estar incompleto e fica de fora.
 */
export function summarizeSubmissions(
  rows: ReportRow[],
  mins: { product_id: string; min_quantity: number }[],
  used: { reportId: string | null; deliveryDate: string }[],
  truncated = false,
  max = 10
): StoreSubmission[] {
  const minByProduct = new Map(mins.map((m) => [m.product_id, Number(m.min_quantity)]));
  const datesByReport = new Map<string, string[]>();
  for (const u of used) if (u.reportId) datesByReport.set(u.reportId, [...(datesByReport.get(u.reportId) ?? []), u.deliveryDate]);

  const byId = new Map<string, StoreSubmission>();
  for (const row of rows) {
    const submission = byId.get(row.submission_id) ?? {
      submissionId: row.submission_id,
      sentAt: row.created_at,
      deliveryDate: row.delivery_date,
      toSeparate: 0,
      usedIn: [],
    };
    const min = minByProduct.get(row.product_id);
    if (min !== undefined && min - Number(row.quantity_reported) > 0) submission.toSeparate += 1;
    for (const date of datesByReport.get(row.id) ?? []) if (!submission.usedIn.includes(date)) submission.usedIn.push(date);
    byId.set(row.submission_id, submission);
  }

  const list = [...byId.values()];
  if (truncated && list.length > 1) list.pop();
  return list.slice(0, max).map((s) => ({ ...s, usedIn: s.usedIn.sort() }));
}
