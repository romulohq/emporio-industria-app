"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMenuAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { NOTE_COLOR_KEYS, isISODate } from "@/lib/calendar";

// As marcações são compartilhadas por quem tem o menu Painel; o banco (RLS) confere o mesmo acesso.

const schema = z.object({
  start_date: z.string().refine(isISODate, "Data inválida."),
  end_date: z.string().refine(isISODate, "Data inválida."),
  text: z.string().trim().min(1).max(200),
  color: z.enum(NOTE_COLOR_KEYS as [string, ...string[]]),
});

export async function addCalendarNote(formData: FormData) {
  await requireMenuAccess("dashboard");
  const start = String(formData.get("start_date") ?? "");
  const end = String(formData.get("end_date") ?? "") || start; // sem data final: só o dia do início
  const parsed = schema.safeParse({
    start_date: start,
    end_date: end,
    text: formData.get("text") ?? "",
    color: formData.get("color") ?? "amber",
  });
  if (!parsed.success) return;
  const { start_date, text, color } = parsed.data;
  // se a data final veio antes da inicial, o período vale do menor ao maior
  const [from, to] = parsed.data.end_date < start_date ? [parsed.data.end_date, start_date] : [start_date, parsed.data.end_date];

  const supabase = await createClient();
  const { error } = await supabase.from("calendar_notes").insert({ start_date: from, end_date: to, text, color });
  if (error) return;

  revalidatePath("/dashboard/calendario");
  redirect(`/dashboard/calendario?ano=${from.slice(0, 4)}&mes=${Number(from.slice(5, 7))}`);
}

export async function deleteCalendarNote(formData: FormData) {
  await requireMenuAccess("dashboard");
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.from("calendar_notes").delete().eq("id", id.data);
  revalidatePath("/dashboard/calendario");
}
