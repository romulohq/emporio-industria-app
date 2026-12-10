import { PageHeader } from "@/components/layout/page-header";
import { MaterialsTabs } from "@/components/compras/materials-tabs";

export default function MateriasPrimasLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <PageHeader
        tone="orange"
        title="Pedidos de matérias-primas"
        subtitle="Compras — contagem do estoque de matérias-primas, câmaras, descartáveis e limpeza da fábrica, e os fornecedores de cada item."
      />
      <MaterialsTabs />
      {children}
    </div>
  );
}
