import { requireUser } from "@/lib/auth/get-session";

// cada área do bloco ADM tem a sua própria trava (usuários e setores: só administradores; lojas e rotas: liberáveis)
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return <>{children}</>;
}
