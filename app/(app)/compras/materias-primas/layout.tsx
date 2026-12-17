import { PageHeader } from "@/components/layout/page-header";
import { MaterialsTabs } from "@/components/compras/materials-tabs";
import { requireComprasAccess } from "@/lib/auth/get-session";

export default async function MateriasPrimasLayout({ children }: { children: React.ReactNode }) {
  await requireComprasAccess("compras-materias");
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
