import { PageHeader } from "@/components/layout/page-header";
import { HortifrutTabs } from "@/components/compras/hortifrut-tabs";
import { requireComprasAccess } from "@/lib/auth/get-session";

export default async function HortifrutLayout({ children }: { children: React.ReactNode }) {
  await requireComprasAccess("compras-hortifrut");
  return (
    <div className="space-y-4">
      <PageHeader className="print:hidden" tone="green" title="Hortifrut" subtitle="Compras" />
      <HortifrutTabs />
      {children}
    </div>
  );
}
