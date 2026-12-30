"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { hashPassword, isValidPassword, isValidUsername, normalizeUsername, parseAppColor } from "@/lib/logistics/driver-auth";
import { requireMenuAccess, requireUser } from "@/lib/auth/get-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { fixedStopsOfCar, fixedStopsOfRoute, insertFixedStops } from "@/lib/logistics/day";
import { swapWithNeighbour } from "@/lib/logistics/stops";
import type { LogisticsStop, LogisticsTrip } from "@/lib/types/database.types";

// Tudo aqui exige o menu Logística e grava só nas tabelas da Logística: as rotas fixas (lojas e dias de entrega)
// só são lidas, nunca alteradas.

async function allowed() {
  await requireMenuAccess("logistica");
  return createAdminClient();
}

function done() {
  revalidatePath("/logistica", "layout");
}

const id = z.string().uuid();
const optionalId = z.preprocess((v) => (v === "" || v == null ? null : v), z.string().uuid().nullable());
const text = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().max(max));

// ---------- rota do dia

export async function moveStop(formData: FormData) {
  const parsed = z.object({ stop_id: id, direction: z.enum(["up", "down"]) }).safeParse({
    stop_id: formData.get("stop_id"),
    direction: formData.get("direction"),
  });
  if (!parsed.success) return;
  const admin = await allowed();

  const { data: stop } = await admin.from("logistics_stops").select("trip_id").eq("id", parsed.data.stop_id).maybeSingle();
  if (!stop) return;
  const { data: siblings } = await admin.from("logistics_stops").select("id, position").eq("trip_id", stop.trip_id);
  const swapped = swapWithNeighbour((siblings ?? []) as { id: string; position: number }[], parsed.data.stop_id, parsed.data.direction);
  if (!swapped) return;
  await Promise.all(swapped.map((s) => admin.from("logistics_stops").update({ position: s.position }).eq("id", s.id)));
  done();
}

export async function addStop(formData: FormData) {
  const parsed = z
    .object({ trip_id: id, store_id: optionalId, label: text(80), note: text(200) })
    .safeParse({
      trip_id: formData.get("trip_id"),
      store_id: formData.get("store_id"),
      label: formData.get("label") ?? "",
      note: formData.get("note") ?? "",
    });
  if (!parsed.success) return;
  const { trip_id, store_id, label, note } = parsed.data;
  if (!store_id && !label) return; // precisa de uma loja ou de um nome para a parada avulsa
  const admin = await allowed();

  const { data: stops } = await admin.from("logistics_stops").select("store_id, position").eq("trip_id", trip_id);
  const list = (stops ?? []) as Pick<LogisticsStop, "store_id" | "position">[];
  if (store_id && list.some((s) => s.store_id === store_id)) return; // a loja já está na rota
  const position = list.reduce((max, s) => Math.max(max, s.position), -1) + 1;

  await admin.from("logistics_stops").insert({
    trip_id,
    store_id: store_id ?? null,
    label: store_id ? null : label,
    note: note || null,
    position,
  });
  done();
}

export async function removeStop(formData: FormData) {
  const parsed = id.safeParse(formData.get("stop_id"));
  if (!parsed.success) return;
  const admin = await allowed();
  await admin.from("logistics_stops").delete().eq("id", parsed.data);
  done();
}

export async function setStopStatus(formData: FormData) {
  const parsed = z
    .object({ stop_id: id, status: z.enum(["pending", "arrived", "done", "skipped"]) })
    .safeParse({ stop_id: formData.get("stop_id"), status: formData.get("status") });
  if (!parsed.success) return;
  const { stop_id, status } = parsed.data;
  const admin = await allowed();
  const now = new Date().toISOString();

  const { data: stop } = await admin.from("logistics_stops").select("*").eq("id", stop_id).maybeSingle();
  if (!stop) return;
  const current = stop as LogisticsStop;

  // o motorista só está em uma loja por vez: ao chegar numa, a que estava aberta é concluída
  if (status === "arrived") {
    await admin
      .from("logistics_stops")
      .update({ status: "done", done_at: now })
      .eq("trip_id", current.trip_id)
      .eq("status", "arrived")
      .neq("id", stop_id);
  }

  await admin
    .from("logistics_stops")
    .update({
      status,
      arrived_at: status === "arrived" ? now : status === "done" ? (current.arrived_at ?? now) : status === "pending" ? null : current.arrived_at,
      done_at: status === "done" ? now : null,
      // marcado à mão na Logística: o local gravado pelo celular não vale mais para o novo estado
      ...(status === "pending" || status === "arrived" ? { arrived_lat: null, arrived_lng: null, arrived_accuracy: null } : {}),
      done_lat: null,
      done_lng: null,
    })
    .eq("id", stop_id);
  done();
}

/** Volta a viagem do dia para a pré-montagem da rota fixa (descarta as mudanças feitas só naquele dia). */
export async function resetTrip(formData: FormData) {
  const parsed = id.safeParse(formData.get("trip_id"));
  if (!parsed.success) return;
  const admin = await allowed();

  const { data: trip } = await admin.from("logistics_trips").select("*").eq("id", parsed.data).maybeSingle();
  if (!trip) return;
  const t = trip as LogisticsTrip;
  if (!t.car && !t.route_id) return; // rota extra não tem rota fixa para voltar
  const fixed = t.car ? await fixedStopsOfCar(admin, t.car, t.trip_date) : await fixedStopsOfRoute(admin, t.route_id!, t.trip_date);
  await admin.from("logistics_stops").delete().eq("trip_id", t.id);
  await insertFixedStops(admin, t.id, fixed);
  done();
}

/** Cria uma rota extra para o dia (sem paradas e sem vínculo com as rotas fixas): as paradas vêm depois. */
export async function createExtraTrip(formData: FormData) {
  const parsed = z
    .object({ trip_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), name: text(60) })
    .safeParse({ trip_date: formData.get("trip_date"), name: formData.get("name") ?? "" });
  if (!parsed.success || Number.isNaN(Date.parse(parsed.data.trip_date))) return;
  const admin = await allowed();
  await admin.from("logistics_trips").insert({ trip_date: parsed.data.trip_date, route_id: null, name: parsed.data.name || "Rota extra" });
  done();
}

/** Exclui uma rota extra (as rotas fixas do dia não podem ser excluídas por aqui). */
export async function deleteExtraTrip(formData: FormData) {
  const parsed = id.safeParse(formData.get("trip_id"));
  if (!parsed.success) return;
  const admin = await allowed();
  await admin.from("logistics_trips").delete().eq("id", parsed.data).is("route_id", null).is("car", null);
  done();
}

/**
 * Tira uma rota fixa de um dia (para quando a rota padrão não vai rodar): só o administrador. Apaga a viagem do dia
 * (paradas e andamento) e registra a exclusão para a rota não ser montada de novo. Vale só para aquele dia.
 */
export async function dismissTrip(formData: FormData) {
  const parsed = id.safeParse(formData.get("trip_id"));
  if (!parsed.success) return;
  const { profile } = await requireUser();
  if (!profile.is_admin) return;
  const admin = await allowed();
  const { data } = await admin.from("logistics_trips").select("*").eq("id", parsed.data).maybeSingle();
  const trip = data as LogisticsTrip | null;
  if (!trip || (!trip.car && !trip.route_id)) return; // rota extra tem a sua própria exclusão
  // viagem antiga por marca não volta a ser montada sozinha, então só o carro precisa do registro
  if (trip.car) {
    await admin.from("logistics_dismissed_trips").upsert({ trip_date: trip.trip_date, car: trip.car }, { onConflict: "trip_date,car", ignoreDuplicates: true });
  }
  await admin.from("logistics_trips").delete().eq("id", trip.id);
  done();
}

/** Devolve ao dia um carro que tinha sido excluído (a rota dele é montada de novo a partir de Rotas). */
export async function restoreTrip(formData: FormData) {
  const parsed = z
    .object({ trip_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), car: z.coerce.number().int().min(1).max(2) })
    .safeParse({ trip_date: formData.get("trip_date"), car: formData.get("car") });
  if (!parsed.success) return;
  const { profile } = await requireUser();
  if (!profile.is_admin) return;
  const admin = await allowed();
  await admin.from("logistics_dismissed_trips").delete().eq("trip_date", parsed.data.trip_date).eq("car", parsed.data.car);
  done();
}

// ---------- motorista e veículo de cada viagem

export async function saveTripAssignment(formData: FormData) {
  const parsed = z
    .object({ trip_id: id, driver_id: optionalId, vehicle_id: optionalId })
    .safeParse({
      trip_id: formData.get("trip_id"),
      driver_id: formData.get("driver_id"),
      vehicle_id: formData.get("vehicle_id"),
    });
  if (!parsed.success) return;
  const admin = await allowed();
  await admin
    .from("logistics_trips")
    .update({ driver_id: parsed.data.driver_id, vehicle_id: parsed.data.vehicle_id })
    .eq("id", parsed.data.trip_id);
  done();
}

// ---------- app do motorista: acesso (usuário e senha) e cor

export async function saveDriverLogin(formData: FormData) {
  const parsed = z
    .object({ driver_id: id, username: z.string().max(60), password: z.string().max(100) })
    .safeParse({
      driver_id: formData.get("driver_id"),
      username: formData.get("username") ?? "",
      password: formData.get("password") ?? "",
    });
  if (!parsed.success) return;
  const admin = await allowed();
  const username = normalizeUsername(parsed.data.username);
  const { password } = parsed.data;

  const { data: existing } = await admin.from("logistics_driver_logins").select("driver_id").eq("driver_id", parsed.data.driver_id).maybeSingle();
  // sem senha nova só vale para quem já tem acesso (troca só o usuário)
  const changesPassword = password !== "";
  if (!isValidUsername(username) || (changesPassword ? !isValidPassword(password) : !existing)) {
    redirect("/logistica/motoristas?aviso=dados-invalidos");
  }

  const { data: taken } = await admin.from("logistics_driver_logins").select("driver_id").eq("username", username).neq("driver_id", parsed.data.driver_id).limit(1);
  if (taken && taken.length > 0) redirect("/logistica/motoristas?aviso=usuario-em-uso");

  const values = {
    username,
    ...(changesPassword ? { password_hash: hashPassword(password), failed_attempts: 0, locked_until: null } : {}),
    updated_at: new Date().toISOString(),
  };
  if (existing) await admin.from("logistics_driver_logins").update(values).eq("driver_id", parsed.data.driver_id);
  else await admin.from("logistics_driver_logins").insert({ driver_id: parsed.data.driver_id, ...values, password_hash: hashPassword(password) });
  done();
  redirect("/logistica/motoristas?aviso=acesso-salvo");
}

export async function removeDriverLogin(formData: FormData) {
  const parsed = id.safeParse(formData.get("driver_id"));
  if (!parsed.success) return;
  const admin = await allowed();
  await admin.from("logistics_driver_logins").delete().eq("driver_id", parsed.data);
  done();
}

export async function saveAppColor(formData: FormData) {
  const color = parseAppColor(String(formData.get("color") ?? ""));
  if (!color) redirect("/logistica/motoristas?aviso=cor-invalida");
  const admin = await allowed();
  await admin.from("logistics_settings").upsert({ key: "driver_app_color", value: color }, { onConflict: "key" });
  done();
}

// ---------- cadastro de motoristas e veículos

export async function createDriver(formData: FormData) {
  const parsed = z
    .object({ name: text(80).pipe(z.string().min(2)), phone: text(30) })
    .safeParse({ name: formData.get("name"), phone: formData.get("phone") ?? "" });
  if (!parsed.success) return;
  const admin = await allowed();
  await admin.from("logistics_drivers").insert({ name: parsed.data.name, phone: parsed.data.phone || null });
  done();
}

export async function setDriverActive(formData: FormData) {
  const parsed = z.object({ driver_id: id, active: z.enum(["true", "false"]) }).safeParse({
    driver_id: formData.get("driver_id"),
    active: formData.get("active"),
  });
  if (!parsed.success) return;
  const admin = await allowed();
  await admin.from("logistics_drivers").update({ active: parsed.data.active === "true" }).eq("id", parsed.data.driver_id);
  done();
}

export async function deleteDriver(formData: FormData) {
  const parsed = id.safeParse(formData.get("driver_id"));
  if (!parsed.success) return;
  const admin = await allowed();
  await admin.from("logistics_drivers").delete().eq("id", parsed.data);
  done();
}

export async function createVehicle(formData: FormData) {
  const parsed = z
    .object({ name: text(80).pipe(z.string().min(2)), plate: text(12) })
    .safeParse({ name: formData.get("name"), plate: formData.get("plate") ?? "" });
  if (!parsed.success) return;
  const admin = await allowed();
  await admin.from("logistics_vehicles").insert({ name: parsed.data.name, plate: parsed.data.plate ? parsed.data.plate.toUpperCase() : null });
  done();
}

export async function setVehicleActive(formData: FormData) {
  const parsed = z.object({ vehicle_id: id, active: z.enum(["true", "false"]) }).safeParse({
    vehicle_id: formData.get("vehicle_id"),
    active: formData.get("active"),
  });
  if (!parsed.success) return;
  const admin = await allowed();
  await admin.from("logistics_vehicles").update({ active: parsed.data.active === "true" }).eq("id", parsed.data.vehicle_id);
  done();
}

export async function deleteVehicle(formData: FormData) {
  const parsed = id.safeParse(formData.get("vehicle_id"));
  if (!parsed.success) return;
  const admin = await allowed();
  await admin.from("logistics_vehicles").delete().eq("id", parsed.data);
  done();
}
