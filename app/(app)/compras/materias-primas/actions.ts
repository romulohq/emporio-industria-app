"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireComprasAccess } from "@/lib/auth/get-session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordCountNotice } from "@/lib/notices/record";
import { firstName } from "@/lib/compras/order";

export type MaterialsResult = { error?: string; saved?: number };

const countSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  entries: z
    .array(z.object({ material_id: z.string().uuid(), quantity: z.number().min(0).max(100_000_000) }))
    .min(1)
    .max(300),
});

/** Salva as quantidades contadas no dia (o salvamento automático envia só o que mudou). */
export async function saveMaterialCount(input: unknown): Promise<MaterialsResult> {
  const { userId, profile } = await requireComprasAccess("compras-materias");
  const parsed = countSchema.safeParse(input);
  if (!parsed.success) return { error: "Contagem inválida." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_material_counts")
    .upsert(
      parsed.data.entries.map((e) => ({
        count_date: parsed.data.date,
        material_id: e.material_id,
        quantity: e.quantity,
        counted_by: userId,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "count_date,material_id" }
    )
    .select("material_id");
  // sem permissão no Compras o banco não dá erro: simplesmente não grava nenhuma linha
  if (error || !data || data.length === 0) return { error: "Não foi possível salvar. Verifique se você tem acesso ao menu Compras." };

  await recordCountNotice({ kind: "materias", date: parsed.data.date, authorId: userId, authorName: firstName(profile.full_name, profile.email), items: data.length });
  return { saved: data.length };
}

const limitsSchema = z
  .array(
    z.object({
      id: z.string().uuid(),
      min_quantity: z.number().min(0).max(100_000_000),
      unit: z.string().trim().min(1).max(12),
    })
  )
  .min(1)
  .max(300);

/** Edita o mínimo e a medida dos itens (em grupos paralelos: um por vez deixava a tela parada). */
export async function updateMaterialLimits(input: unknown): Promise<MaterialsResult> {
  await requireComprasAccess("compras-materias");
  const parsed = limitsSchema.safeParse(input);
  if (!parsed.success) return { error: "Valores inválidos: o mínimo não pode ser negativo e a medida não pode ficar vazia." };

  const supabase = await createClient();
  let failed = 0;
  const CHUNK = 12;
  for (let i = 0; i < parsed.data.length; i += CHUNK) {
    const results = await Promise.all(
      parsed.data
        .slice(i, i + CHUNK)
        .map((row) => supabase.from("stock_materials").update({ min_quantity: row.min_quantity, unit: row.unit }).eq("id", row.id).select("id"))
    );
    for (const { data, error } of results) if (error || !data || data.length === 0) failed += 1;
  }

  revalidatePath("/compras/materias-primas");
  if (failed > 0) return { error: `${failed} item(ns) não foram salvos (verifique se você tem acesso ao menu Compras); os demais foram salvos.` };
  return { saved: parsed.data.length };
}

/** Código novo para o link público de contagem; o link antigo deixa de funcionar. */
export async function rotateMaterialsToken(): Promise<MaterialsResult> {
  await requireComprasAccess("compras-materias");
  // o código do link fica numa tabela só de administradores: quem tem Matérias-primas gera o link pelo servidor
  const admin = createAdminClient();
  const { error } = await admin
    .from("app_settings")
    .upsert({ key: "materials_count_token", value: randomBytes(18).toString("base64url"), updated_at: new Date().toISOString() });
  if (error) return { error: "Não foi possível gerar o link." };
  revalidatePath("/compras/materias-primas");
  return {};
}
