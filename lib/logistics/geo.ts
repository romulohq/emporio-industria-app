/** Posição enviada pelo celular do motorista. */
export type GeoPoint = { lat: number; lng: number; accuracy?: number | null };

/** Latitude e longitude possíveis (e números de verdade). */
export function isValidPoint(p: unknown): p is GeoPoint {
  if (!p || typeof p !== "object") return false;
  const { lat, lng, accuracy } = p as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  return accuracy == null || (typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy >= 0);
}

/** Abre o ponto no Google Maps (funciona no computador e no celular, sem chave). */
export function mapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

/** Mapa do OpenStreetMap para colocar numa moldura, com o alfinete no ponto. */
export function osmEmbedUrl(lat: number, lng: number): string {
  const d = 0.006; // ~600 m de cada lado
  const bbox = [lng - d, lat - d, lng + d, lat + d].map((n) => n.toFixed(6)).join(",");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

/** Distância entre dois pontos, em metros (haversine). */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (n: number) => (n * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** "agora", "há 3 min", "há 2 h" */
export function agoLabel(minutes: number): string {
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  return `há ${Math.floor(minutes / 60)} h`;
}
