import { PageHeader } from "@/components/layout/page-header";

export default function MateriasPrimasLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <PageHeader
        tone="orange"
        title="Matérias-primas"
        subtitle="Compras — contagem do estoque de matérias-primas, câmaras, descartáveis e limpeza da fábrica. Informe a quantidade contada; o nível de abastecimento do mínimo é calculado na hora."
      />
      {children}
    </div>
  );
}
