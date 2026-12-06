import "server-only";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createSessionToken,
  DEFAULT_APP_COLOR,
  parseAppColor,
  readSessionToken,
  SESSION_HOURS,
  sessionMatchesPassword,
} from "@/lib/logistics/driver-auth";
import type { LogisticsDriver, LogisticsDriverLogin } from "@/lib/types/database.types";

export const SESSION_COOKIE = "motorista_sessao";

// A sessão é assinada com a chave de serviço do Supabase (já existe nos dois ambientes; nunca vai para o navegador).
function secret(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY ausente");
  return key;
}

export async function startDriverSession(driverId: string, passwordHash: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, createSessionToken(driverId, passwordHash, secret()), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/motorista",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function endDriverSession() {
  const jar = await cookies();
  jar.delete({ name: SESSION_COOKIE, path: "/motorista" });
}

/** O motorista logado (sessão válida, motorista ativo e senha ainda a mesma), ou null. */
export async function currentDriver(): Promise<LogisticsDriver | null> {
  const jar = await cookies();
  const session = readSessionToken(jar.get(SESSION_COOKIE)?.value, secret());
  if (!session) return null;
  const admin = createAdminClient();
  const [{ data: driver }, { data: login }] = await Promise.all([
    admin.from("logistics_drivers").select("*").eq("id", session.driverId).maybeSingle(),
    admin.from("logistics_driver_logins").select("*").eq("driver_id", session.driverId).maybeSingle(),
  ]);
  if (!driver || !login || !(driver as LogisticsDriver).active) return null;
  if (!sessionMatchesPassword(session, (login as LogisticsDriverLogin).password_hash)) return null;
  return driver as LogisticsDriver;
}

/** A cor do app, escolhida em Motoristas e veículos. */
export async function appColor(): Promise<string> {
  const admin = createAdminClient();
  const { data } = await admin.from("logistics_settings").select("value").eq("key", "driver_app_color").maybeSingle();
  return parseAppColor((data as { value: string } | null)?.value) ?? DEFAULT_APP_COLOR;
}
