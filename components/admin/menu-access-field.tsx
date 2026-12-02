import { MENU_ITEMS, allowedMenus } from "@/lib/nav/menu";
import { Label } from "@/components/ui/label";

/** Caixas de seleção com os menus que a pessoa pode ver (campo `menu_access`). */
export function MenuAccessField({ defaultValue }: { defaultValue?: readonly string[] | null }) {
  const selected = new Set<string>(allowedMenus(defaultValue));
  return (
    <div>
      <Label>Menus que a pessoa pode ver</Label>
      <div className="space-y-1 rounded-md border border-neutral-200 p-3">
        {MENU_ITEMS.map((item) => (
          <label key={item.key} className="flex items-center gap-2 text-sm text-neutral-700">
            <input type="checkbox" name="menu_access" value={item.key} defaultChecked={selected.has(item.key)} />
            {item.label}
          </label>
        ))}
      </div>
      <p className="mt-1 text-xs text-neutral-500">
        Os itens do bloco ADM (Usuários, Setores, Lojas…) aparecem só para administradores.
      </p>
    </div>
  );
}
