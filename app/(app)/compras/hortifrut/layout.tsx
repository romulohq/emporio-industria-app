import { PageHeader } from "@/components/layout/page-header";
import { HortifrutTabs } from "@/components/compras/hortifrut-tabs";

export default function HortifrutLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <PageHeader className="print:hidden" tone="green" title="Hortifrut" subtitle="Compras" />
      <HortifrutTabs />
      {children}
    </div>
  );
}
