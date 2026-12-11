/** Marcas das lojas: Empório do Pão (nome começa com EDP) e Empório Café (nome começa com EC). */
export type Brand = "pao" | "cafe";

export const BRANDS: { key: Brand; label: string; prefix: string }[] = [
  { key: "pao", label: "Empório do Pão", prefix: "EDP" },
  { key: "cafe", label: "Empório Café", prefix: "EC" },
];

export const BRAND_LABEL: Record<Brand, string> = { pao: "Empório do Pão", cafe: "Empório Café" };

export function parseBrand(value: string | null | undefined): Brand | null {
  return value === "pao" || value === "cafe" ? value : null;
}

/** Café quando o nome começa com "EC"; qualquer outra loja é Empório do Pão. */
export function storeBrandOf(name: string): Brand {
  return /^EC(\s|$)/i.test(name.trim()) ? "cafe" : "pao";
}

/** Rota com marca só aceita lojas da mesma marca (EC na rota do Café, EDP na rota do Pão); rota sem marca (Rui) aceita qualquer loja. */
export function storeFitsRoute(storeName: string, routeBrand: Brand | null | undefined): boolean {
  if (!routeBrand) return true;
  const name = storeName.trim();
  return routeBrand === "cafe" ? /^EC(\s|$)/i.test(name) : /^EDP(\s|$)/i.test(name);
}

export function brandMismatchMessage(routeBrand: Brand): string {
  return routeBrand === "cafe"
    ? "Rotas do Empório Café só aceitam lojas com o nome iniciado por EC (ex.: EC Oto Aldeota)."
    : "Rotas do Empório do Pão só aceitam lojas com o nome iniciado por EDP (ex.: EDP Beni).";
}
