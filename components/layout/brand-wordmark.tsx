import { SHEET_THEME, type Brand } from "@/lib/stores/brand";

/** A logo da marca (Empório do Pão ou Empório Café), vetorial, pintada com a cor característica da marca no sistema. */
const FILES: Record<Brand, { src: string; ratio: number; label: string }> = {
  pao: { src: "/brand/emporio-do-pao.svg", ratio: 604.8 / 226.7, label: "Empório do Pão" },
  cafe: { src: "/brand/emporio-cafe.svg", ratio: 532.6 / 223.6, label: "Empório Café" },
};

export function BrandWordmark({ brand, heightMm = 12 }: { brand: Brand; heightMm?: number }) {
  const { src, ratio, label } = FILES[brand];
  const mask = `url(${src})`;
  return (
    <span
      role="img"
      aria-label={label}
      className="inline-block shrink-0"
      style={{
        height: `${heightMm}mm`,
        aspectRatio: String(ratio),
        backgroundColor: SHEET_THEME[brand].main,
        WebkitMaskImage: mask,
        maskImage: mask,
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskSize: "100% 100%",
        maskSize: "100% 100%",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
      }}
    />
  );
}
