/** Aba da Logística ainda sem conteúdo: só marca o lugar e diz para que ela serve. */
export function ComingSoon({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-12 text-center">
      <p className="text-base font-medium text-neutral-800">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-neutral-500">{children}</p>
      <p className="mt-4 text-xs font-medium uppercase tracking-wide text-neutral-400">Em breve</p>
    </div>
  );
}
