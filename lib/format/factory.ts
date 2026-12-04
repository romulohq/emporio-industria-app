import type { ProductionUnit } from "@/lib/types/database.types";

/** Nome da fábrica como a equipe fala (o cadastro da unidade pode ter outro nome). */
const FACTORY_LABELS: Record<string, string> = {
  "osorio-de-paiva": "Fábrica Osório",
  "rui-barbosa": "Fábrica Rui Barbosa",
};

export function factoryLabel(unit: Pick<ProductionUnit, "slug" | "name">): string {
  return FACTORY_LABELS[unit.slug] ?? unit.name;
}

/** Fábrica efetiva do produto: a escolhida à mão, ou (se nunca definida) a da unidade do setor dele. */
export function effectiveFactoryId(factoryUnitId: string | null | undefined, sectorUnitId: string | null | undefined) {
  return factoryUnitId ?? sectorUnitId ?? "";
}
