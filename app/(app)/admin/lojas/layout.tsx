import { requireAreaAccess } from "@/lib/auth/get-session";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireAreaAccess("lojas");
  return <>{children}</>;
}
