import { requireMenuAccess } from "@/lib/auth/get-session";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireMenuAccess("pedidos-osorio");
  return <>{children}</>;
}
