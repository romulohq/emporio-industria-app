import { PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/get-session";
import { Button } from "@/components/ui/button";
import { ProductsBrowser } from "@/components/products/products-browser";
import { ProdutosTabs } from "@/components/products/produtos-tabs";
import type { Product, ProductionUnit, Sector } from "@/lib/types/database.types";

export default async function ProdutosPage() {
  const { profile } = await requireUser();
  const supabase = await createClient();

  const [{ data: products }, { data: sectors }, { data: units }] = await Promise.all([
    supabase.from("products").select("*").is("converted_to", null).order("name"),
    supabase.from("sectors").select("*").order("name"),
    supabase.from("production_units").select("*"),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Produtos e fichas técnicas"
        subtitle={`${(products ?? []).length} produtos · cadastro, medida, preço de custo e fichas técnicas`}
        actions={
          <>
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
          </>
        }
      />

      <ProdutosTabs />

      <ProductsBrowser
        products={(products ?? []) as Product[]}
        sectors={(sectors ?? []) as Sector[]}
        units={(units ?? []) as ProductionUnit[]}
      />
    </div>
  );
}
