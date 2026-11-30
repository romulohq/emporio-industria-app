import { cn } from "@/lib/utils";

/**
 * Cabeçalho das telas do menu: cartão roxo (o mesmo tom do Painel) com o título, uma frase de apoio e,
 * à direita, as ações da tela; logo abaixo, uma linha laranja separada que divide o topo do conteúdo.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** botões e links da tela, mostrados à direita do cartão */
  actions?: React.ReactNode;
  /** ex.: "print:hidden" para telas que têm folha impressa */
  className?: string;
}) {
  return (
    <div className={className}>
      <div
        className="relative flex flex-wrap items-center gap-3 overflow-hidden rounded-2xl px-6 py-5 text-white shadow-[0_12px_28px_-10px_rgba(124,98,245,0.55)]"
        style={{ backgroundImage: "linear-gradient(100deg, #7c7df3 0%, #7461f4 62%, #7a60f5 100%)" }}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute left-[66%] top-1/2 aspect-square h-[240%] -translate-y-1/2 rounded-full bg-white/[0.12]"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute -bottom-[70%] right-[4%] aspect-square h-[120%] rounded-full bg-white/[0.07]"
        />
        <div className="relative min-w-0">
          <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-white/80">{subtitle}</p>}
        </div>
        {actions && <div className={cn("relative ml-auto flex flex-wrap items-center gap-3")}>{actions}</div>}
      </div>
      <div aria-hidden className="mt-3.5 h-1 rounded-full bg-orange-500" />
    </div>
  );
}
