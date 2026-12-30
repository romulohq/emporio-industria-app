/** Liga os produtos da contagem aos itens do cronograma de produção, que nem sempre usam o mesmo nome. */
import { nameSimilarity } from "@/lib/erp/manual-production";

// o que se escreve de um jeito na contagem e de outro no cronograma
const SPELLINGS: [RegExp, string][] = [
  [/\*.*$/, ""], // observação colada no nome do produto: "PÃO CARIOCA (...) *Estoque max"
  [/\bESFIHA\b/g, "ESFIRRA"],
  [/\bPARA\b/g, ""],
  [/\b(ESTROGONOFE|STROGONOFFE)\b/g, "ESTROGONOFE"],
  [/\bENROLADINHO\b/g, "ENROLADO"],
  [/\bSOBREPALETA\b/g, "PALETA"],
  [/\bSUINA EMP\b/g, "SUINA EMPANADA"],
  [/\bFRICASSE DE FRANGO\b/g, "FRICASSE"],
  [/\bBIFE DE CARNE\b/g, "BIFE GRELHADO"],
];

function normalize(name: string): string {
  const plain = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  return SPELLINGS.reduce((text, [from, to]) => text.replace(from, to), plain);
}

/** O item do cronograma que corresponde ao produto; null quando não há um claramente parecido. */
export function scheduleItemFor<T extends { name: string }>(productName: string, items: T[]): T | null {
  const target = normalize(productName);
  let best: { item: T; score: number } | null = null;
  let tie = false;
  for (const item of items) {
    const score = nameSimilarity(target, normalize(item.name));
    if (!best || score > best.score) {
      best = { item, score };
      tie = false;
    } else if (score === best.score) {
      tie = true;
    }
  }
  return best && best.score >= 0.6 && !tie ? best.item : null;
}

/**
 * Produtos que estão no cronograma do dia, com a ação marcada (Produzir, Assar, Empacotar...).
 * `items` é o cronograma inteiro, para o produto não cair num item só parecido que por acaso é o de hoje.
 */
export function scheduledToday(
  products: { id: string; name: string }[],
  items: { id: string; name: string }[],
  todayCells: { item_id: string; label: string }[]
): Map<string, string> {
  const labelByItem = new Map(todayCells.map((c) => [c.item_id, c.label]));
  const result = new Map<string, string>();
  for (const product of products) {
    const item = scheduleItemFor(product.name, items);
    const label = item ? labelByItem.get(item.id) : undefined;
    if (label) result.set(product.id, label);
  }
  return result;
}
