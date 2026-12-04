/**
 * Categorias da folha de romaneio da Fábrica Osório de Paiva: os produtos de cada loja aparecem em blocos,
 * na ordem abaixo. A categoria sai do setor do produto; na Cozinha, o nome separa as proteínas do resto.
 */
export const OSORIO_CATEGORIES = ["SALGADOS", "PÃES", "PROTEÍNAS", "MOLHOS, SOPAS E OUTROS"] as const;
export type OsorioCategory = (typeof OSORIO_CATEGORIES)[number] | "OUTROS";

/** Itens da Cozinha que não são proteína: molhos, patês, caldos e sopas, purê e recheios. */
const KITCHEN_NOT_PROTEIN = /\b(MOLHO|PATE|CALDO|CANJA|SOPA|PURE|RECHEIO)\b/;

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase();

export function osorioCategoryOf(sectorName: string, productName: string): OsorioCategory {
  switch (sectorName) {
    case "Salgados":
    case "Folheados":
      return "SALGADOS";
    case "Pães":
      return "PÃES";
    case "Cozinha":
      return KITCHEN_NOT_PROTEIN.test(fold(productName)) ? "MOLHOS, SOPAS E OUTROS" : "PROTEÍNAS";
    default:
      return "OUTROS";
  }
}

/** Posição do bloco na folha (menor primeiro); setores fora da lista ficam no fim. */
export function osorioCategoryRank(category: OsorioCategory): number {
  const index = (OSORIO_CATEGORIES as readonly string[]).indexOf(category);
  return index === -1 ? OSORIO_CATEGORIES.length : index;
}
