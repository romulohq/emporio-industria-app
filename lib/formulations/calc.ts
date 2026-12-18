import { autoYield } from "@/lib/recipes/yield";

export type BaseUnit = "kg" | "peça";

export const BASE_UNITS: { value: BaseUnit; label: string; plural: string }[] = [
  { value: "kg", label: "kg", plural: "kg" },
  { value: "peça", label: "peça", plural: "peças" },
];

/** Unidades aceitas nas linhas de uma formulação. */
export const LINE_UNITS = ["g", "kg", "mL", "L", "und"] as const;

const nf = (maxFraction: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: maxFraction });

/**
 * Deixa a quantidade na unidade mais fácil de ler: 1 500 g vira 1,5 kg e 0,25 kg vira 250 g (idem para mL / L).
 * Unidades que não são peso nem volume (und, pct...) ficam como estão.
 */
export function formatAmount(quantity: number, unit: string): { value: string; unit: string } {
  const u = unit.trim();
  const key = u.toLowerCase();
  let q = quantity;
  let out = u;
  if (key === "g" && q >= 1000) {
    q /= 1000;
    out = "kg";
  } else if (key === "kg" && q > 0 && q < 1) {
    q *= 1000;
    out = "g";
  } else if (key === "ml" && q >= 1000) {
    q /= 1000;
    out = "L";
  } else if (key === "l" && q > 0 && q < 1) {
    q *= 1000;
    out = "mL";
  }
  const small = out === "g" || out === "mL";
  return { value: nf(small ? 1 : 3).format(q), unit: out };
}

/** Quantidade de cada linha para a quantidade que se vai preparar do item base (as linhas são "por 1 kg / 1 peça"). */
export function scaleLines<T extends { quantity: number }>(lines: T[], amount: number): (T & { total: number })[] {
  return lines.map((l) => ({ ...l, total: Math.round(l.quantity * amount * 10000) / 10000 }));
}

export type ReferenceProportion = {
  /** quanto do item base a ficha da marinada usa (em kg) */
  baseKg: number;
  /** o que a marinada rende sem o item base (em kg) */
  marinadeKg: number;
  /** kg de marinada para cada kg do item base */
  perKg: number;
};

/**
 * A ficha da marinada traz o item base (a carne) como ingrediente. Daí sai a proporção que ela já usa:
 * o que a marinada rende SEM a carne, dividido pela carne. Serve de sugestão para a formulação.
 * Devolve null quando a ficha não tem a carne, ou quando não dá para somar em kg.
 */
export function referenceProportion(
  lines: { rawMaterialId: string | null; quantity: number; unit: string }[],
  baseRawMaterialId: string | null
): ReferenceProportion | null {
  if (!baseRawMaterialId) return null;
  const base = lines.filter((l) => l.rawMaterialId === baseRawMaterialId);
  if (base.length === 0) return null;
  const baseSum = autoYield(base.map((l) => ({ quantity: l.quantity, unit: l.unit })));
  const others = autoYield(lines.filter((l) => l.rawMaterialId !== baseRawMaterialId).map((l) => ({ quantity: l.quantity, unit: l.unit })));
  if (!baseSum || baseSum.quantity <= 0 || !others || others.quantity <= 0) return null;
  return { baseKg: baseSum.quantity, marinadeKg: others.quantity, perKg: Math.round((others.quantity / baseSum.quantity) * 10000) / 10000 };
}

/** Lê um número digitado em português ("0,5", "1.250,5"); null se não for um número maior que zero. */
export function parsePositive(text: string): number | null {
  const t = text.trim().replace(/\s/g, "");
  if (!t) return null;
  const normalized = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : null;
}
