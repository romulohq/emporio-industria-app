import { UserForm } from "@/components/admin/user-form";
import { createUser } from "@/app/(app)/admin/usuarios/actions";

export default function NovoUsuarioPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-neutral-900">Novo usuário</h1>
      <UserForm action={createUser} />
    </div>
  );
}
