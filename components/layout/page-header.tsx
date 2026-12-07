import { cn } from "@/lib/utils";

/** Cores do cartão: roxo (padrão, o tom do Painel), verde (hortifrut) ou grafite (Logística). */
const TONES = {
  purple: {
    gradient: "linear-gradient(100deg, #7c7df3 0%, #7461f4 62%, #7a60f5 100%)",
    shadow: "shadow-[0_12px_28px_-10px_rgba(124,98,245,0.55)]",
    text: "",
    line: "bg-orange-500",
    lineSize: "h-1",
    circle: "",
  },
  green: {
    gradient: "linear-gradient(100deg, #9ad66a 0%, #8fce5f 55%, #7dbd4f 100%)",
    shadow: "shadow-[0_12px_28px_-10px_rgba(125,189,79,0.55)]",
    // o verde é claro: uma sombra leve no texto mantém o branco legível
    text: "[text-shadow:0_1px_2px_rgba(0,0,0,0.22)]",
    // cinza esverdeado que combina com o verde (no lugar do laranja)
    line: "bg-[#c4c7b6]",
    lineSize: "h-1",
    circle: "",
  },
  // grafite escuro com divisória cinza fininha (Logística)
  graphite: {
    gradient: "linear-gradient(100deg, #20242d 0%, #272c36 60%, #2b313c 100%)",
    shadow: "shadow-[0_12px_28px_-10px_rgba(32,36,45,0.55)]",
    text: "",
    line: "bg-[#d1d5db]",
    lineSize: "h-px",
    // as formas do canto, em tom de grafite
    circle: "!bg-[#353c4a]/60",
  },
} as const;

/**
 * Cabeçalho das telas do menu: cartão roxo (o mesmo tom do Painel) com o título, uma frase de apoio e,
 * à direita, as ações da tela; logo abaixo, uma linha separada (laranja; cinza esverdeado no tom verde) que divide o topo do conteúdo.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  className,
  tone = "purple",
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** botões e links da tela, mostrados à direita do cartão */
  actions?: React.ReactNode;
  /** ex.: "print:hidden" para telas que têm folha impressa */
  className?: string;
  tone?: keyof typeof TONES;
}) {
  const t = TONES[tone];
  return (
    <div className={className}>
      <div
        className={cn("relative flex flex-wrap items-center gap-3 overflow-hidden rounded-2xl px-6 py-5 text-white", t.shadow, t.text)}
        style={{ backgroundImage: t.gradient }}
      >
        <span
          aria-hidden
          className={cn("pointer-events-none absolute left-[66%] top-1/2 aspect-square h-[240%] -translate-y-1/2 rounded-full bg-white/[0.12]", t.circle)}
        />
        <span
          aria-hidden
          className={cn("pointer-events-none absolute -bottom-[70%] right-[4%] aspect-square h-[120%] rounded-full bg-white/[0.07]", t.circle, t.circle && "!bg-[#353c4a]/40")}
        />
        <div className="relative min-w-0">
          <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-white/80">{subtitle}</p>}
        </div>
        {actions && <div className={cn("relative ml-auto flex flex-wrap items-center gap-3")}>{actions}</div>}
      </div>
      <div aria-hidden className={cn("mt-3.5 rounded-full", t.lineSize, t.line)} />
    </div>
  );
}
