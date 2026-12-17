import { SHEET_THEME, type Brand } from "@/lib/stores/brand";

/** A logo do Fabri (/fabri-logo.png, 1060×236) em duas cores da marca: o ícone na cor principal e o nome na cor escura. */
const MARK_SHARE = 34.7; // % da largura onde termina o ícone (as letras começam em ~37,6%)
const LOGO = "url(/fabri-logo.png)";

export function FabriBrandLogo({ brand, heightMm = 8 }: { brand: Brand; heightMm?: number }) {
  const theme = SHEET_THEME[brand];
  const layer = (left: number, width: number, color: string, position: string) => ({
    position: "absolute" as const,
    top: 0,
    bottom: 0,
    left: `${left}%`,
    width: `${width}%`,
    backgroundColor: color,
    WebkitMaskImage: LOGO,
    maskImage: LOGO,
    WebkitMaskRepeat: "no-repeat",
    maskRepeat: "no-repeat",
    WebkitMaskSize: `${10000 / width}% 100%`,
    maskSize: `${10000 / width}% 100%`,
    WebkitMaskPosition: position,
    maskPosition: position,
    WebkitPrintColorAdjust: "exact" as const,
    printColorAdjust: "exact" as const,
  });
  return (
    <span role="img" aria-label="Fabri" className="relative inline-block shrink-0" style={{ height: `${heightMm}mm`, aspectRatio: "1060 / 236" }}>
      <span style={layer(0, MARK_SHARE, theme.main, "0 0")} />
      <span style={layer(MARK_SHARE, 100 - MARK_SHARE, theme.dark, "100% 0")} />
    </span>
  );
}
