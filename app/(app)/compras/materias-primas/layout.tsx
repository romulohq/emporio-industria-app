import { PageHeader } from "@/components/layout/page-header";
import { MaterialsTabs } from "@/components/compras/materials-tabs";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { LateAlert } from "@/components/compras/late-alert";
import { loadLateItems } from "@/lib/compras/late";
import { fortalezaDateISO } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export default async function MateriasPrimasLayout({ children }: { children: React.ReactNode }) {
  await requireComprasAccess("compras-materias");
  const today = fortalezaDateISO();
  const late = await loadLateItems(await createClient(), today);
  return (
    <div className="space-y-4">
      <PageHeader
        tone="orange"
        title="Pedidos de matérias-primas"
        subtitle="Compras — contagem do estoque de matérias-primas, câmaras, descartáveis e limpeza da fábrica, e os fornecedores de cada item."
      />
      <MaterialsTabs />
      {children}
      <LateAlert items={late} today={today} />
    </div>
  );
}
