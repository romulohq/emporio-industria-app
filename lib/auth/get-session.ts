import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { COMPRAS_ITEMS, MENU_ITEMS, allowedAreas, allowedCompras, allowedMenus, type AreaKey, type ComprasKey, type MenuKey } from "@/lib/nav/menu";
import type { Profile, Sector } from "@/lib/types/database.types";

export type SessionContext = {
  userId: string;
  email: string | null;
  profile: Profile;
  sectors: Sector[];
};

/**
 * Loads the current user's profile + sector memberships.
 * UX-level gating only — RLS is the real enforcement, this just
 * avoids rendering pages the user has no data access to.
 */
export async function requireUser(): Promise<SessionContext> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!profile) {
    redirect("/login");
  }

  const { data: sectorLinks } = await supabase
    .from("user_sectors")
    .select("sectors(*)")
    .eq("user_id", user.id);

  const sectors = (sectorLinks ?? [])
    .map((link) => (link as unknown as { sectors: Sector }).sectors)
    .filter(Boolean);

  return { userId: user.id, email: user.email ?? null, profile, sectors };
}

/**
 * Barra o acesso a uma seção do menu que a pessoa não tem liberada: manda para o primeiro menu liberado
 * (ou para "sem acesso", se não houver nenhum). Vale para todos, administradores incluídos.
 */
export async function requireMenuAccess(key: MenuKey): Promise<SessionContext> {
  const session = await requireUser();
  const allowed = allowedMenus(session.profile.menu_access);
  if (allowed.includes(key)) return session;
  const first = MENU_ITEMS.find((i) => allowed.includes(i.key));
  redirect(first ? first.href : "/sem-acesso");
}

/**
 * Barra o acesso a uma parte do Compras (Matérias-primas ou Hortifrut) que a pessoa não tem liberada. Quem só tem a outra
 * parte vai para ela; quem não tem nenhuma vai para "sem acesso". Administradores entram em ambas.
 */
export async function requireComprasAccess(key: ComprasKey): Promise<SessionContext> {
  const session = await requireMenuAccess("compras");
  const allowed = allowedCompras(session.profile.menu_access, session.profile.is_admin);
  if (allowed.includes(key)) return session;
  const other = COMPRAS_ITEMS.find((i) => allowed.includes(i.key));
  redirect(other ? other.href : "/sem-acesso");
}

/** Áreas do ADM (Lojas, Rotas) liberadas a quem não é administrador: administradores entram sempre. */
export async function requireAreaAccess(key: AreaKey): Promise<SessionContext> {
  const session = await requireUser();
  if (allowedAreas(session.profile.menu_access, session.profile.is_admin).includes(key)) return session;
  redirect("/dashboard");
}

/**
 * Ações sobre os pedidos (atualizar ordem, aprovar pedido atrasado, ajustar o pedido de uma loja): administradores
 * ou quem tem o menu de Pedidos da unidade (Rui: "pedidos"; Osório: "pedidos-osorio"). Sem a unidade, vale qualquer um dos dois.
 */
export async function requireOrdersAccess(unit?: "rui" | "osorio"): Promise<SessionContext> {
  const session = await requireUser();
  if (session.profile.is_admin) return session;
  const allowed = allowedMenus(session.profile.menu_access);
  const ok = unit === "rui" ? allowed.includes("pedidos") : unit === "osorio" ? allowed.includes("pedidos-osorio") : allowed.includes("pedidos") || allowed.includes("pedidos-osorio");
  if (ok) return session;
  redirect("/dashboard");
}

export async function requireAdmin(): Promise<SessionContext> {
  const session = await requireUser();
  if (!session.profile.is_admin) {
    redirect("/dashboard");
  }
  return session;
}

/** Para route handlers: devolve a sessão do admin ou null (sem redirecionar, para responder 401/403 em JSON). */
export async function getAdminSession(): Promise<SessionContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (!profile || !profile.is_admin) return null;

  return { userId: user.id, email: user.email ?? null, profile: profile as Profile, sectors: [] };
}
