"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMenuAccess } from "@/lib/auth/get-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { fixedStopsOfRoute, insertFixedStops } from "@/lib/logistics/day";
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
  const fixed = await fixedStopsOfRoute(admin, t.route_id, t.trip_date);
  await admin.from("logistics_stops").delete().eq("trip_id", t.id);
  await insertFixedStops(admin, t.id, fixed);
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
