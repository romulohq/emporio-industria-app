import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth/get-session";
import { Sidebar } from "@/components/nav/sidebar";
import { CountNotices } from "@/components/notices/count-notices";
import { allowedNoticeKinds } from "@/lib/notices/count-notices";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { userId, profile, sectors } = await requireUser();
  // menu lateral: fixo aberto só se a pessoa fixou (alfinete); senão fica recolhido, só os ícones
  const pinned = (await cookies()).get("sidebar-pinned")?.value === "1";

  return (
    <div className="flex min-h-screen">
      <Sidebar profile={profile} sectors={sectors} initialPinned={pinned} />
      <main className="min-w-0 flex-1 p-6 md:p-8 print:p-0">{children}</main>
      <CountNotices userId={userId} kinds={allowedNoticeKinds(profile.menu_access, profile.is_admin)} />
    </div>
  );
}
