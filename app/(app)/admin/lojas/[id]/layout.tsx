import { StoreTabs } from "@/components/admin/store-tabs";

export default async function LojaLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="space-y-4">
      <StoreTabs storeId={id} />
      {children}
    </div>
  );
}
