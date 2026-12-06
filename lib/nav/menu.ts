/** Itens do menu lateral que podem ser liberados ou escondidos por pessoa. */
export const MENU_ITEMS = [
  { key: "dashboard", label: "Painel", href: "/dashboard" },
  { key: "produtos", label: "Produtos", href: "/produtos" },
  { key: "estoque", label: "Estoque", href: "/estoque" },
  { key: "pedidos", label: "Pedidos Rui", href: "/pedidos" },
  { key: "pedidos-osorio", label: "Pedidos Osório", href: "/pedidos-osorio" },
  { key: "compras", label: "Compras", href: "/compras/hortifrut" },
  { key: "produtividade", label: "Produtividade", href: "/produtividade" },
  { key: "logistica", label: "Logística", href: "/logistica" },
  { key: "historico", label: "Histórico", href: "/historico" },
] as const;

export type MenuKey = (typeof MENU_ITEMS)[number]["key"];

export const MENU_KEYS = MENU_ITEMS.map((i) => i.key) as [MenuKey, ...MenuKey[]];

/** Áreas do bloco ADM que um não administrador pode receber (Usuários, Setores etc. seguem só para administradores). */
export const AREA_ITEMS = [
  { key: "lojas", label: "Lojas", href: "/admin/lojas" },
  { key: "rotas", label: "Rotas", href: "/admin/rotas" },
] as const;

export type AreaKey = (typeof AREA_ITEMS)[number]["key"];

export const AREA_KEYS = AREA_ITEMS.map((i) => i.key) as [AreaKey, ...AreaKey[]];

/** Áreas do ADM liberadas: administradores têm todas; os demais, só as que foram marcadas. */
export function allowedAreas(menuAccess: readonly string[] | null | undefined, isAdmin: boolean): AreaKey[] {
  if (isAdmin) return [...AREA_KEYS];
  return AREA_KEYS.filter((k) => menuAccess?.includes(k));
}

/** Menus liberados da pessoa; sem a lista (coluna ainda não criada), vale o acesso a tudo. */
export function allowedMenus(menuAccess: readonly string[] | null | undefined): MenuKey[] {
  if (!menuAccess) return [...MENU_KEYS];
  return MENU_KEYS.filter((k) => menuAccess.includes(k));
}
