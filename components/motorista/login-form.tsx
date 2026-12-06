"use client";

import { useActionState } from "react";
import { loginDriver, type LoginState } from "@/app/motorista/actions";
import { BigButton } from "@/components/motorista/submit-button";

export function LoginForm({ color }: { color: string }) {
  const [state, action] = useActionState<LoginState, FormData>(loginDriver, {});
  const input = "h-14 w-full rounded-xl border border-neutral-300 bg-white px-4 text-base text-neutral-900 outline-none focus:border-neutral-500";

  return (
    <form action={action} className="space-y-3">
      <input name="username" placeholder="Usuário" autoComplete="username" autoCapitalize="none" autoCorrect="off" required className={input} />
      <input name="password" type="password" placeholder="Senha" autoComplete="current-password" required className={input} />
      {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{state.error}</p>}
      <BigButton className="text-white" style={{ backgroundColor: color }}>
        Entrar
      </BigButton>
    </form>
  );
}
