export type MaterialRow = {
  id: string;
  name: string;
  groupName: string;
  unit: string;
  min: number;
  position: number;
  /** nome da matéria-prima do cadastro à qual o item está vinculado (null = sem vínculo) */
  rawMaterialName: string | null;
  quantity: number | null;
  lastDate: string | null;
  lastQuantity: number | null;
};

/** Quantidade digitada ("1,5" ou "1.5"): número >= 0, ou null quando vazio/inválido. */
export function parseQuantity(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Nome para exibir: sem o prefixo "MP " das matérias-primas. */
export function displayName(name: string): string {
  return name.replace(/^MP\s+/i, "");
}

/** Agrupa por setor da lista, na ordem em que o primeiro item de cada grupo aparece (pela posição). */
export function groupMaterials<T extends { groupName: string; position: number }>(rows: T[]): { groupName: string; rows: T[] }[] {
  const sorted = [...rows].sort((a, b) => a.position - b.position);
  const groups = new Map<string, T[]>();
  for (const r of sorted) groups.set(r.groupName, [...(groups.get(r.groupName) ?? []), r]);
  return [...groups.entries()].map(([groupName, list]) => ({ groupName, rows: list }));
}
