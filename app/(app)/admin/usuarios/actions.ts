"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/get-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeMenuAccess } from "@/lib/nav/menu";
import { z } from "zod";
import { createUserSchema, updateUserSectorsSchema } from "@/lib/validations/user";

export type FormState = { error?: string } | undefined;

/**
 * O que a pessoa vê é controlado pelos menus liberados (não mais por setor). Para quem não é administrador,
 * o acesso aos dados continua passando pelos setores, então ligamos todos os setores a ela.
 */
async function grantAllSectors(admin: ReturnType<typeof createAdminClient>, userId: string, isAdmin: boolean) {
  if (isAdmin) return;
  const { data: sectors } = await admin.from("sectors").select("id");
  await admin.from("user_sectors").delete().eq("user_id", userId);
  const rows = (sectors ?? []).map((s) => ({ user_id: userId, sector_id: (s as { id: string }).id }));
  if (rows.length > 0) await admin.from("user_sectors").insert(rows);
}

export async function createUser(_prevState: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();

  const parsed = createUserSchema.safeParse({
    email: formData.get("email"),
    full_name: formData.get("full_name"),
    password: formData.get("password"),
    is_admin: formData.get("is_admin") === "on",
    menu_access: formData.getAll("menu_access"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  }

  const { email, full_name, password, is_admin } = parsed.data;
  const menu_access = normalizeMenuAccess(parsed.data.menu_access);
  const admin = createAdminClient();

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name },
  });

  if (createError || !created.user) {
    return { error: "Não foi possível criar o usuário. E-mail já cadastrado?" };
  }

  const userId = created.user.id;

  // handle_new_user trigger already inserted the profiles row; now set admin flag + sectors.
  await admin.from("profiles").update({ is_admin, full_name, menu_access }).eq("id", userId);
  await grantAllSectors(admin, userId, is_admin);

  revalidatePath("/admin/usuarios");
  redirect("/admin/usuarios");
}

export async function updateUserSectors(formData: FormData) {
  await requireAdmin();

  const parsed = updateUserSectorsSchema.safeParse({
    user_id: formData.get("user_id"),
    is_admin: formData.get("is_admin") === "on",
    menu_access: formData.getAll("menu_access"),
  });

  if (!parsed.success) return;

  const { user_id, is_admin } = parsed.data;
  const menu_access = normalizeMenuAccess(parsed.data.menu_access);
  const admin = createAdminClient();

  await admin.from("profiles").update({ is_admin, menu_access }).eq("id", user_id);
  await grantAllSectors(admin, user_id, is_admin);

  revalidatePath("/admin/usuarios");
  revalidatePath(`/admin/usuarios/${user_id}`);
}

export type DeleteUserResult = { error?: string; ok?: boolean };

/**
 * Deletes a user account for good: the login is removed (so the same e-mail can be registered
 * again later, with a new password), along with their sector links and personal reminders. What
 * they registered stays in the system without their name (see migration 39).
 */
export async function deleteUser(userId: string): Promise<DeleteUserResult> {
  const session = await requireAdmin();
  if (!z.string().uuid().safeParse(userId).success) return { error: "Usuário inválido." };
  if (userId === session.userId) return { error: "Você não pode excluir a sua própria conta." };

  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("id, is_admin").eq("id", userId).maybeSingle();
  if (!target) return { error: "Usuário não encontrado." };

  // there must always be someone able to manage users
  if (target.is_admin) {
    const { count } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("is_admin", true)
      .neq("id", userId);
    if (!count) return { error: "Este é o único administrador. Crie outro antes de excluí-lo." };
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return { error: "Não foi possível excluir o usuário. Tente novamente." };

  revalidatePath("/admin/usuarios");
  return { ok: true };
}
