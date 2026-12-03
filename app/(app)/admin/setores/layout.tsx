import { requireAdmin } from "@/lib/auth/get-session";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <>{children}</>;
}
