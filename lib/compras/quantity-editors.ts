import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Quem pode alterar a quantidade do pedido no Recebimento em tempo real: a lista de usuários em app_settings
 * (purchase_quantity_editors). Ser administrador não basta. Sem lista, ninguém altera.
 */
export async function canEditPurchaseQuantity(userId: string): Promise<boolean> {
  const { data } = await createAdminClient().from("app_settings").select("value").eq("key", "purchase_quantity_editors").maybeSingle();
  try {
    const ids: unknown = JSON.parse((data?.value as string | undefined) ?? "[]");
    return Array.isArray(ids) && ids.includes(userId);
  } catch {
    return false;
  }
}
