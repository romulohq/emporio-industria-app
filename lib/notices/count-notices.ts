import { allowedCompras, allowedMenus } from "@/lib/nav/menu";

/** Avisos de contagem lançada no sistema (hortifrut, matéria-prima e produtos congelados). */
export type CountKind = "hortifrut" | "materias" | "congelados";

export type CountNotice = {
  id: string;
  kind: CountKind;
  count_date: string;
  author_id: string | null;
  author_name: string;
  items: number;
  created_at: string;
  updated_at: string;
};

export const COUNT_KINDS: Record<CountKind, { label: string; what: string; table: "hortifruti_counts" | "stock_material_counts" | "stock_counts" }> = {
  hortifrut: { label: "Hortifrut", what: "a contagem de hortifrut", table: "hortifruti_counts" },
  materias: { label: "Matéria-prima", what: "a contagem de matéria-prima", table: "stock_material_counts" },
  congelados: { label: "Produtos congelados", what: "a contagem de produtos congelados", table: "stock_counts" },
};

/** Cada aviso é só de quem tem o módulo dele: a parte correspondente do Compras, ou o Estoque para os congelados. */
export function allowedNoticeKinds(menuAccess: readonly string[] | null | undefined, isAdmin: boolean): CountKind[] {
  const menus = allowedMenus(menuAccess);
  const parts = menus.includes("compras") ? allowedCompras(menuAccess, isAdmin) : [];
  const kinds: CountKind[] = [];
  if (parts.includes("compras-hortifrut")) kinds.push("hortifrut");
  if (parts.includes("compras-materias")) kinds.push("materias");
  if (menus.includes("estoque")) kinds.push("congelados");
  return kinds;
}

/** O salvamento automático grava item a item: tudo da mesma pessoa dentro deste intervalo é um aviso só. */
export const SAME_NOTICE_HOURS = 3;

/** Nome de quem conta pelo link público sem se identificar. */
export const UNNAMED_COUNTER = "Alguém pelo link público";

/** Os avisos que a pessoa ainda não fechou, do mais novo para o mais antigo. */
export function pendingNotices<T extends { id: string; updated_at: string }>(notices: T[], dismissed: ReadonlySet<string>): T[] {
  return notices.filter((n) => !dismissed.has(n.id)).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

const day = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(date);
const br = (isoDay: string) => `${isoDay.slice(8, 10)}/${isoDay.slice(5, 7)}`;

/** "hoje às 08:12" ou "28/12 às 08:12"; avisa quando a contagem é de outro dia. */
export function noticeWhen(notice: { updated_at: string; count_date: string }, now: Date): string {
  const at = new Date(notice.updated_at);
  const sent = day(at);
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit" }).format(at);
  const when = `${sent === day(now) ? "hoje" : br(sent)} às ${time}`;
  return notice.count_date === sent ? when : `${when} · contagem de ${br(notice.count_date)}`;
}
