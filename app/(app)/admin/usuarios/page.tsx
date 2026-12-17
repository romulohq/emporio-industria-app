import { PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { UserRowMenu } from "@/components/admin/user-row-menu";
import { requireAdmin } from "@/lib/auth/get-session";
import { COMPRAS_ITEMS, MENU_ITEMS, allowedCompras, allowedMenus } from "@/lib/nav/menu";
import type { Profile } from "@/lib/types/database.types";

export default async function UsuariosPage() {
  const { userId } = await requireAdmin();
  const supabase = await createClient();

  const { data: profiles } = await supabase.from("profiles").select("*").order("full_name");
  const labelByKey = Object.fromEntries(MENU_ITEMS.map((i) => [i.key, i.label]));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Usuários"
        subtitle="Quem acessa o Fabri e quais menus cada pessoa pode ver."
        actions={
          <Link href="/admin/usuarios/novo">
            <Button>Novo usuário</Button>
          </Link>
        }
      />

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-2">Nome</th>
              <th className="px-4 py-2">E-mail</th>
              <th className="px-4 py-2">Perfil</th>
              <th className="px-4 py-2">Menus liberados</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {((profiles ?? []) as Profile[]).map((profile) => (
              <tr key={profile.id} className="border-t border-neutral-100">
                <td className="px-4 py-2 font-medium text-neutral-900">
                  {profile.full_name ?? "—"}
                </td>
                <td className="px-4 py-2">{profile.email}</td>
                <td className="px-4 py-2">
                  {profile.is_admin ? <Badge tone="blue">Admin</Badge> : <Badge>Usuário</Badge>}
                </td>
                <td className="px-4 py-2">
                  {(() => {
                    const menus = allowedMenus(profile.menu_access);
                    if (menus.length === MENU_ITEMS.length && allowedCompras(profile.menu_access, false).length === COMPRAS_ITEMS.length) return "Todos";
                    return (
                      menus
                        .map((k) => {
                          if (k !== "compras") return labelByKey[k];
                          const parts = allowedCompras(profile.menu_access, false);
                          return parts.length === COMPRAS_ITEMS.length ? "Compras" : `Compras (${COMPRAS_ITEMS.filter((p) => parts.includes(p.key)).map((p) => p.label).join(", ") || "nada"})`;
                        })
                        .join(", ") || "Nenhum"
                    );
                  })()}
                </td>
                <td className="px-4 py-2 text-right">
                  <UserRowMenu
                    userId={profile.id}
                    name={profile.full_name ?? ""}
                    email={profile.email ?? ""}
                    isSelf={profile.id === userId}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
