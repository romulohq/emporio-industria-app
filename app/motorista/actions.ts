"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fortalezaDateISO } from "@/lib/dates";
import { createAdminClient } from "@/lib/supabase/admin";
import { LOCK_MINUTES, MAX_FAILED_ATTEMPTS, normalizeUsername, verifyPassword } from "@/lib/logistics/driver-auth";
import { currentDriver, endDriverSession, startDriverSession } from "@/lib/logistics/driver-session";
import type { LogisticsDriver, LogisticsDriverLogin, LogisticsStop, LogisticsTrip } from "@/lib/types/database.types";

export type LoginState = { error?: string };

const INVALID = "Usuário ou senha incorretos.";
// uma conferência de senha "no vazio", para usuário inexistente demorar o mesmo que senha errada
const DUMMY_HASH = "scrypt$00000000000000000000000000000000$" + "00".repeat(64);

export async function loginDriver(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = z
    .object({ username: z.string().max(60), password: z.string().max(100) })
    .safeParse({ username: formData.get("username") ?? "", password: formData.get("password") ?? "" });
  if (!parsed.success) return { error: INVALID };
  const username = normalizeUsername(parsed.data.username);
  const admin = createAdminClient();

  const { data } = await admin.from("logistics_driver_logins").select("*").eq("username", username).maybeSingle();
  const login = data as LogisticsDriverLogin | null;

  if (login?.locked_until && new Date(login.locked_until).getTime() > Date.now()) {
    return { error: `Muitas tentativas erradas. Tente de novo em alguns minutos.` };
  }

  const ok = verifyPassword(parsed.data.password, login?.password_hash ?? DUMMY_HASH) && !!login;
  if (!ok || !login) {
    if (login) {
      const attempts = login.failed_attempts + 1;
      const lock = attempts >= MAX_FAILED_ATTEMPTS;
      await admin
        .from("logistics_driver_logins")
        .update({
          failed_attempts: lock ? 0 : attempts,
          locked_until: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null,
        })
        .eq("driver_id", login.driver_id);
    }
    return { error: INVALID };
  }

  const { data: driver } = await admin.from("logistics_drivers").select("*").eq("id", login.driver_id).maybeSingle();
  if (!driver || !(driver as LogisticsDriver).active) return { error: "Este acesso está desativado. Fale com a logística." };

  await admin.from("logistics_driver_logins").update({ failed_attempts: 0, locked_until: null }).eq("driver_id", login.driver_id);
  await startDriverSession(login.driver_id, login.password_hash);
  redirect("/motorista");
}

export async function logoutDriver() {
  await endDriverSession();
  redirect("/motorista");
}

/** A parada, só se a viagem é de hoje e é deste motorista. */
async function myStop(stopId: string) {
  const driver = await currentDriver();
  if (!driver) return null;
  const admin = createAdminClient();
  const { data: stop } = await admin.from("logistics_stops").select("*").eq("id", stopId).maybeSingle();
  if (!stop) return null;
  const { data: trip } = await admin.from("logistics_trips").select("*").eq("id", (stop as LogisticsStop).trip_id).maybeSingle();
  const t = trip as LogisticsTrip | null;
  if (!t || t.driver_id !== driver.id || t.trip_date !== fortalezaDateISO()) return null;
  return { admin, stop: stop as LogisticsStop };
}

function refresh() {
  revalidatePath("/motorista");
  revalidatePath("/logistica", "layout");
}

const stopId = z.string().uuid();

/** Check-in: o motorista chegou na loja (marca o início do tempo na loja). */
export async function checkIn(formData: FormData) {
  const parsed = stopId.safeParse(formData.get("stop_id"));
  if (!parsed.success) return;
  const mine = await myStop(parsed.data);
  if (!mine || mine.stop.status !== "pending") return;
  // só uma loja aberta por vez
  const { data: open } = await mine.admin.from("logistics_stops").select("id").eq("trip_id", mine.stop.trip_id).eq("status", "arrived").limit(1);
  if (open && open.length > 0) return;
  await mine.admin
    .from("logistics_stops")
    .update({ status: "arrived", arrived_at: new Date().toISOString(), done_at: null })
    .eq("id", mine.stop.id)
    .eq("status", "pending");
  refresh();
}

/** Confirmar entrega: o motorista está saindo da loja (marca o fim do tempo na loja). */
export async function confirmDelivery(formData: FormData) {
  const parsed = stopId.safeParse(formData.get("stop_id"));
  if (!parsed.success) return;
  const mine = await myStop(parsed.data);
  if (!mine || mine.stop.status !== "arrived") return;
  await mine.admin
    .from("logistics_stops")
    .update({ status: "done", done_at: new Date().toISOString() })
    .eq("id", mine.stop.id)
    .eq("status", "arrived");
  refresh();
}
