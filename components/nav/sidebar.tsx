import {
  LayoutDashboard,
  Package,
  Boxes,
  ClipboardList,
  History,
  ShoppingCart,
  BarChart3,
  FileUp,
  Tags,
  Users,
  Building2,
  Store,
  Route,
  Truck,
  LogOut,
} from "lucide-react";
import { signOut } from "@/app/(auth)/login/actions";
import { NavLink, labelClass } from "@/components/nav/nav-link";
import { SidebarGroup } from "@/components/nav/sidebar-group";
import { SidebarShell } from "@/components/nav/sidebar-shell";
import { allowedAreas, allowedCompras, allowedMenus, type AreaKey, type ComprasKey, type MenuKey } from "@/lib/nav/menu";
import type { Profile, Sector } from "@/lib/types/database.types";

type NavItem = {
  /** chave do menu liberado por pessoa (lib/nav/menu.ts) */
  key: MenuKey;
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  /** submenu that opens when the item is clicked */
  children?: { href: string; label: string; /** parte do Compras necessária para ver este item */ part?: ComprasKey }[];
  /** address prefix of the item's section (the submenu stays open inside it) */
  basePath?: string;
};

const NAV_ITEMS: NavItem[] = [
  { key: "dashboard", href: "/dashboard", label: "Painel", icon: LayoutDashboard },
  { key: "produtos", href: "/produtos", label: "Produtos", icon: Package },
  { key: "estoque", href: "/estoque", label: "Estoque", icon: Boxes },
  { key: "pedidos", href: "/pedidos", label: "Pedidos Rui", icon: ClipboardList },
  { key: "pedidos-osorio", href: "/pedidos-osorio", label: "Pedidos Osório", icon: ClipboardList },
  {
    key: "compras",
    href: "/compras/hortifrut",
    label: "Compras",
    icon: ShoppingCart,
    basePath: "/compras",
    children: [
      { href: "/compras/hortifrut", label: "Hortifrut", part: "compras-hortifrut" },
      { href: "/compras/materias-primas", label: "Matérias-primas", part: "compras-materias" },
    ],
  },
  { key: "produtividade", href: "/produtividade", label: "Produtividade", icon: BarChart3 },
  { key: "logistica", href: "/logistica", label: "Logística", icon: Truck },
  { key: "historico", href: "/historico", label: "Histórico", icon: History },
];

/** `area`: itens que dá para liberar a quem não é administrador; os demais são só de administradores */
const ADMIN_ITEMS: { href: string; label: string; icon: typeof Users; area?: AreaKey }[] = [
  { href: "/admin/usuarios", label: "Usuários", icon: Users },
  { href: "/admin/setores", label: "Setores", icon: Building2 },
  { href: "/admin/lojas", label: "Lojas", icon: Store, area: "lojas" },
  { href: "/admin/rotas", label: "Rotas", icon: Route, area: "rotas" },
  { href: "/importar-erp", label: "Importar ERP", icon: FileUp },
  { href: "/cadastro-produtos-erp", label: "Produtos ERP", icon: Tags },
];

const ICON = "h-[18px] w-[18px]";

export function Sidebar({
  profile,
  sectors,
  initialPinned = false,
}: {
  profile: Profile;
  sectors: Sector[];
  /** menu fixo aberto (escolha da pessoa, guardada num cookie) */
  initialPinned?: boolean;
}) {
  const allowed = allowedMenus(profile.menu_access);
  const areas = allowedAreas(profile.menu_access, profile.is_admin);
  const comprasParts = allowedCompras(profile.menu_access, profile.is_admin);
  const adminItems = ADMIN_ITEMS.filter((item) => (profile.is_admin ? true : item.area && areas.includes(item.area)));
  return (
    <SidebarShell initialPinned={initialPinned}>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-2 pt-6">
        {NAV_ITEMS.filter((item) => allowed.includes(item.key)).map((item) =>
          item.children ? (
            <SidebarGroup
              key={item.label}
              label={item.label}
              icon={<item.icon className={ICON} strokeWidth={2} />}
              basePath={item.basePath ?? item.href}
              items={item.children.filter((child) => !child.part || comprasParts.includes(child.part))}
            />
          ) : (
            <NavLink
              key={item.href + item.label}
              href={item.href}
              label={item.label}
              icon={<item.icon className={ICON} strokeWidth={2} />}
            />
          )
        )}

        {adminItems.length > 0 && (
          <>
            {/* recolhido, o título vira uma linha fina que separa o bloco */}
            <div className="relative mb-1 mt-5 h-5">
              <p
                className={`absolute inset-x-0 top-0 px-3 text-xs font-semibold uppercase tracking-wide text-neutral-400 ${labelClass}`}
              >
                ADM
              </p>
              <hr className="absolute inset-x-3 top-2.5 border-neutral-200 group-data-[open=true]/sb:hidden" />
            </div>
            {adminItems.map((item) => (
              <NavLink
                key={item.href}
                href={item.href}
                label={item.label}
                icon={<item.icon className={ICON} strokeWidth={2} />}
              />
            ))}
          </>
        )}
      </nav>

      {/* aberto: cartão com o usuário; recolhido: só o botão de sair */}
      <div className="m-3 rounded-xl bg-neutral-50 p-3 group-data-[open=false]/sb:hidden">
        <p className="truncate text-sm font-semibold text-neutral-800">{profile.full_name ?? profile.email}</p>
        <p className="mb-3 truncate text-xs text-neutral-500">
          {profile.is_admin ? "Administrador" : sectors.map((s) => s.name).join(", ") || "Sem setor"}
        </p>
        <form action={signOut}>
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-sm text-neutral-600 hover:bg-neutral-100"
          >
            <LogOut className="h-4 w-4" />
            Sair
          </button>
        </form>
      </div>
      <form action={signOut} className="m-3 group-data-[open=true]/sb:hidden">
        <button
          type="submit"
          title="Sair"
          aria-label="Sair"
          className="flex h-10 w-12 items-center justify-center rounded-xl text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800"
        >
          <LogOut className={ICON} strokeWidth={2} />
        </button>
      </form>
    </SidebarShell>
  );
}
