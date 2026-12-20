import { BarChart3 } from "lucide-react";
import { requireMenuAccess } from "@/lib/auth/get-session";

export default async function IndicadoresPage() {
  await requireMenuAccess("compras");
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-neutral-200 bg-white px-6 py-16 text-center">
      <BarChart3 className="h-8 w-8 text-neutral-300" />
      <p className="text-base font-semibold text-neutral-700">Indicadores</p>
      <p className="text-sm text-neutral-400">Em breve</p>
    </div>
  );
}
