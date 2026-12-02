"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import type { FormState } from "@/app/(app)/admin/usuarios/actions";
import { MenuAccessField } from "@/components/admin/menu-access-field";

const initialState: FormState = undefined;

export function UserForm({
  action,
  defaultIsAdmin,
  defaultMenuAccess,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  defaultIsAdmin?: boolean;
  defaultMenuAccess?: string[];
}) {
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <form action={formAction} className="max-w-lg space-y-4">
      <div>
        <Label htmlFor="full_name">Nome completo</Label>
        <Input id="full_name" name="full_name" required />
      </div>

      <div>
        <Label htmlFor="email">E-mail</Label>
        <Input id="email" name="email" type="email" required />
      </div>

      <div>
        <Label htmlFor="password">Senha inicial</Label>
        <PasswordInput id="password" name="password" minLength={6} required />
      </div>

      <MenuAccessField defaultValue={defaultMenuAccess} />

      <label className="flex items-center gap-2 text-sm text-neutral-700">
        <input type="checkbox" name="is_admin" defaultChecked={defaultIsAdmin} />
        Administrador (acesso ao bloco ADM: usuários, setores, lojas, rotas…)
      </label>

      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}

      <Button type="submit" disabled={pending}>
        {pending ? "Salvando..." : "Salvar"}
      </Button>
    </form>
  );
}
