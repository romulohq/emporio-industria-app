import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/get-session";
import { Button } from "@/components/ui/button";
import { ProductsBrowser } from "@/components/products/products-browser";
import { ProdutosTabs } from "@/components/products/produtos-tabs";
import type { Product, Sector } from "@/lib/types/database.types";

export default async function ProdutosPage() {
  const { profile } = await requireUser();
  const supabase = await createClient();

  const [{ data: products }, { data: sectors }] = await Promise.all([
    supabase.from("products").select("*").is("converted_to", null).order("name"),
    supabase.from("sectors").select("*").order("name"),
  ]);

  return (
    <div className="space-y-4">
      {/* cartão roxo no mesmo tom do Painel e, logo abaixo, uma linha laranja separada que divide o topo das abas */}
      <div className="-mb-2">
        <div
          className="relative flex flex-wrap items-center gap-3 overflow-hidden rounded-2xl px-6 py-6 text-white shadow-[0_12px_28px_-10px_rgba(124,98,245,0.55)]"
          style={{ backgroundImage: "linear-gradient(100deg, #7c7df3 0%, #7461f4 62%, #7a60f5 100%)" }}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute left-[66%] top-1/2 aspect-square h-[240%] -translate-y-1/2 rounded-full bg-white/[0.12]"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute -bottom-[70%] right-[4%] aspect-square h-[120%] rounded-full bg-white/[0.07]"
          />
          <div className="relative">
            <h1 className="text-2xl font-medium tracking-tight">Produtos e fichas técnicas</h1>
            <p className="mt-1 text-sm text-white/80">
              {(products ?? []).length} produtos · cadastro, estoque mínimo e fichas técnicas
            </p>
          </div>
          <div className="relative ml-auto flex items-center gap-3">
            {profile.is_admin && (
              <Link
                href="/produtos/alteracoes"
                className="rounded-md border border-white/35 bg-white/15 px-3.5 py-2 text-sm font-medium text-white hover:bg-white/25"
              >
                Alterações recentes
              </Link>
            )}
            <Link href="/produtos/novo">
              <Button>Novo produto</Button>
            </Link>
          </div>
        </div>
        <div aria-hidden className="mt-3.5 h-1 rounded-full bg-orange-500" />
      </div>

      <ProdutosTabs />

      <ProductsBrowser products={(products ?? []) as Product[]} sectors={(sectors ?? []) as Sector[]} />
    </div>
  );
}
