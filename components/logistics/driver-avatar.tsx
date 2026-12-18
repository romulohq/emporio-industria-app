/** Os visuais do boneco: os dois primeiros seguem os modelos enviados; os demais variam camisa, fundo, cabelo e pele. */
const LOOKS = [
  { bg: "#f08a3c", skin: "#e8a779", hair: "#2b2230", shirt: "#37c6dd" },
  { bg: "#2fa39b", skin: "#e8a779", hair: "#d9602f", shirt: "#f2c53d" },
  { bg: "#7b6be0", skin: "#c98a5e", hair: "#1f1b24", shirt: "#f0f0ea", mark: "#c98a5e" },
  { bg: "#e5677d", skin: "#f1bf98", hair: "#6b3f26", shirt: "#2f6fb5" },
  { bg: "#4f9d5d", skin: "#a8683f", hair: "#18151a", shirt: "#f08a3c" },
  { bg: "#3a78c9", skin: "#f1bf98", hair: "#c9a14a", shirt: "#d9453d" },
  { bg: "#d9b23f", skin: "#8a5230", hair: "#241c1a", shirt: "#7b6be0" },
  { bg: "#8a8f9c", skin: "#e8a779", hair: "#a8452c", shirt: "#4f9d5d" },
] as const;

/** Boneco de motorista (busto sem rosto, estilo ilustração). `index` escolhe o visual; sem índice, uma silhueta cinza. */
export function DriverAvatar({ index, size = 72, className = "" }: { index: number | null; size?: number; className?: string }) {
  const look =
    index === null ? { bg: "#e5e5e5", skin: "#bdbdbd", hair: "#a3a3a3", shirt: "#cfcfcf" } : LOOKS[((index % LOOKS.length) + LOOKS.length) % LOOKS.length];

  return (
    <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-hidden="true" className={className}>
      <defs>
        <clipPath id={`avatar-clip-${index ?? "none"}`}>
          <circle cx="50" cy="50" r="50" />
        </clipPath>
      </defs>
      <g clipPath={`url(#avatar-clip-${index ?? "none"})`}>
        <rect width="100" height="100" fill={look.bg} />
        {/* ombros e camisa */}
        <path d="M6 104 C8 80 26 70 50 70 C74 70 92 80 94 104 Z" fill={look.shirt} />
        {/* gola */}
        <path d="M40 71 L50 84 L60 71 Z" fill={look.skin} />
        {/* pescoço */}
        <rect x="43" y="56" width="14" height="18" rx="5" fill={look.skin} />
        {/* cabeça */}
        <ellipse cx="50" cy="40" rx="18" ry="21" fill={look.skin} />
        {/* cabelo */}
        <path d="M31 40 C28 20 40 13 52 13 C66 13 74 24 69 41 C66 32 60 27 50 27 C40 27 34 32 31 40 Z" fill={look.hair} />
      </g>
    </svg>
  );
}

export const DRIVER_LOOK_COUNT = LOOKS.length;

/**
 * Cores da fita do dia, tiradas do boneco: "a caminho" usa a cor do fundo e "na loja" a da camisa
 * (quando a camisa é clara demais para aparecer na fita, vale a cor da pele). Sem boneco, cinzas.
 */
export function driverTimelineColors(index: number | null): { travel: string; store: string } {
  if (index === null) return { travel: "#a3a3a3", store: "#737373" };
  const look: { bg: string; shirt: string; mark?: string } = LOOKS[((index % LOOKS.length) + LOOKS.length) % LOOKS.length];
  return { travel: look.bg, store: look.mark ?? look.shirt };
}

/** Cor de destaque do motorista (a do fundo do boneco), para a linha de progresso. */
export function driverAccent(index: number | null): string {
  return index === null ? "#a3a3a3" : LOOKS[((index % LOOKS.length) + LOOKS.length) % LOOKS.length].bg;
}
