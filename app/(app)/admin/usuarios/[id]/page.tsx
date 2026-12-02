import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { updateUserSectors } from "@/app/(app)/admin/usuarios/actions";
import { MenuAccessField } from "@/components/admin/menu-access-field";
import type { Profile } from "@/lib/types/database.types";

export default async function EditarUsuarioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", id).single();

  if (!profile) notFound();

  const p = profile as Profile;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">{p.full_name ?? p.email}</h1>
        <p className="text-sm text-neutral-500">{p.email}</p>
      </div>

      <form action={updateUserSectors} className="max-w-lg space-y-4">
        <input type="hidden" name="user_id" value={p.id} />

        <MenuAccessField defaultValue={p.menu_access} />

        <label className="flex items-center gap-2 text-sm text-neutral-700">
          <input type="checkbox" name="is_admin" defaultChecked={p.is_admin} />
          Administrador (acesso ao bloco ADM: usuários, setores, lojas, rotas…)
        </label>

        <Button type="submit">Salvar alterações</Button>
      </form>
    </div>
  );
}
