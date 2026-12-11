import { notFound } from "next/navigation";
import { OsorioBrandTabs } from "@/components/orders/osorio-brand-tabs";
import { parseBrand } from "@/lib/stores/brand";

export default async function OsorioMarcaLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ marca: string }>;
}) {
  const brand = parseBrand((await params).marca);
  if (!brand) notFound();
  return (
    <div className="space-y-4">
      <OsorioBrandTabs active={brand} />
      {children}
    </div>
  );
}
