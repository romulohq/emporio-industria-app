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

/** Dentro do menu Compras: o que cada pessoa pode usar (Matérias-primas e/ou Hortifrut). */
export const COMPRAS_ITEMS = [
  { key: "compras-materias", label: "Matérias-primas", href: "/compras/materias-primas" },
  { key: "compras-hortifrut", label: "Hortifrut", href: "/compras/hortifrut" },
] as const;

export type ComprasKey = (typeof COMPRAS_ITEMS)[number]["key"];

export const COMPRAS_KEYS = COMPRAS_ITEMS.map((i) => i.key) as [ComprasKey, ...ComprasKey[]];

/** Partes do Compras liberadas: administradores e quem ainda não tem a lista têm todas; os demais, só as marcadas. */
export function allowedCompras(menuAccess: readonly string[] | null | undefined, isAdmin: boolean): ComprasKey[] {
  if (isAdmin || !menuAccess) return [...COMPRAS_KEYS];
  return COMPRAS_KEYS.filter((k) => menuAccess.includes(k));
}

/**
 * Ajusta a lista de acessos antes de salvar: sem o menu Compras não há partes do Compras; com o menu e nenhuma parte
 * marcada, a pessoa recebe as duas (Compras sem nada dentro não serviria para nada).
 */
export function normalizeMenuAccess(menuAccess: readonly string[]): string[] {
  const list = [...new Set(menuAccess)];
  const hasCompras = list.includes("compras");
  const rest = list.filter((k) => !(COMPRAS_KEYS as readonly string[]).includes(k));
  if (!hasCompras) return rest;
  const parts = COMPRAS_KEYS.filter((k) => list.includes(k));
  return [...rest, ...(parts.length > 0 ? parts : COMPRAS_KEYS)];
}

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
