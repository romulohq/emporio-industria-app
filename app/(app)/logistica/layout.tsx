import { PageHeader } from "@/components/layout/page-header";
import { LogisticaTabs } from "@/components/logistics/logistica-tabs";
import { requireMenuAccess } from "@/lib/auth/get-session";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireMenuAccess("logistica");
  return (
    <div className="space-y-6">
      <PageHeader title="Logística" subtitle="Fábrica Osório de Paiva — motoristas, rotas e entregas do dia" tone="graphite" />
      <LogisticaTabs />
      {children}
    </div>
  );
}
