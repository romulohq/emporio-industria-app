import { storeBrandOf } from "@/lib/stores/brand";

export type LinkStore = { id: string; name: string; unitId: string | null; active: boolean };

/**
 * As outras lojas que usam o mesmo link de relato e são da mesma marca da loja de origem: o que pode ser repetido ao
 * acrescentar um produto. Empório Café só repete com Empório Café, Empório do Pão só com Empório do Pão, e sempre dentro
 * da mesma unidade (Rui Barbosa ou Osório), que é o que separa os links de relato.
 */
export function sameLinkStores(origin: LinkStore, all: LinkStore[]): LinkStore[] {
  if (!origin.unitId) return [];
  const brand = storeBrandOf(origin.name);
  return all
    .filter((s) => s.id !== origin.id && s.active && s.unitId === origin.unitId && storeBrandOf(s.name) === brand)
    .sort((a, b) => a.name.localeCompare(b.name, "pt"));
}
