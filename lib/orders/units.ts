/**
 * Os pedidos existem em duas frentes com as mesmas telas: "Pedidos Rui" (produção da Unidade Rui Barbosa:
 * Confeitaria, Pão e Embalagens, dividida por setor) e "Pedidos Osório" (congelados da Fábrica Osório de Paiva,
 * em pacotes, uma lista de produtos sem divisão por setor). Cada tela recebe um destes contextos.
 */
import type { Brand } from "@/lib/stores/brand";

export type OrdersContext = {
  key: "rui" | "osorio";
  /** unidade de produção (production_units.slug) cujas lojas e produtos a tela mostra */
  unitSlug: string;
  /** endereço base das telas desta frente */
  basePath: string;
  title: string;
  /** as ordens são divididas por setor (com responsáveis e impressão por colaborador) */
  bySector: boolean;
  /** endereço do link geral onde a loja escolhe o seu nome para pedir */
  storePickerPath: string;
  /** Osório: a tela mostra só as lojas das rotas desta marca (Empório do Pão ou Empório Café) */
  brand?: Brand;
};

export const RUI_ORDERS: OrdersContext = {
  key: "rui",
  unitSlug: "rui-barbosa",
  basePath: "/pedidos",
  title: "Pedidos Rui",
  bySector: true,
  storePickerPath: "/relatar-estoque",
};

export const OSORIO_ORDERS: OrdersContext = {
  key: "osorio",
  unitSlug: "osorio-de-paiva",
  basePath: "/pedidos-osorio",
  title: "Pedidos Osório",
  bySector: false,
  storePickerPath: "/relatar-estoque/osorio",
};

/** Pedidos Osório de uma marca: mesmas telas, só com as lojas das rotas dessa marca. */
export function osorioOrdersFor(brand: Brand): OrdersContext {
  return {
    ...OSORIO_ORDERS,
    brand,
    basePath: `${OSORIO_ORDERS.basePath}/${brand}`,
    title: brand === "cafe" ? "Pedidos Empório Café" : "Pedidos Empório do Pão",
  };
}

/** Unidade em que a loja pede: a "unidade do pedido" do produto (ex.: pct) quando houver, senão a unidade dele. */
export function orderUnitOf(product: { unit: string; order_unit?: string | null }): string {
  return product.order_unit?.trim() || product.unit;
}
