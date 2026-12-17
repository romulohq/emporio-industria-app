import { AREA_ITEMS, COMPRAS_ITEMS, MENU_ITEMS, allowedCompras, allowedMenus } from "@/lib/nav/menu";
import { Label } from "@/components/ui/label";

/** Caixas de seleção com os menus que a pessoa pode ver (campo `menu_access`). */
export function MenuAccessField({ defaultValue }: { defaultValue?: readonly string[] | null }) {
  const selected = new Set<string>([
    ...allowedMenus(defaultValue),
    ...AREA_ITEMS.map((i) => i.key).filter((k) => defaultValue?.includes(k)),
    ...allowedCompras(defaultValue, false),
  ]);
  return (
    <div>
      <Label>Menus que a pessoa pode ver</Label>
      <div className="space-y-1 rounded-md border border-neutral-200 p-3">
        {MENU_ITEMS.map((item) => (
          <div key={item.key}>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <input type="checkbox" name="menu_access" value={item.key} defaultChecked={selected.has(item.key)} />
              {item.label}
            </label>
            {item.key === "compras" && (
              <div className="ml-6 mt-1 space-y-1 border-l border-neutral-200 pl-3">
                <p className="text-xs text-neutral-500">Dentro de Compras, a pessoa pode usar:</p>
                {COMPRAS_ITEMS.map((part) => (
                  <label key={part.key} className="flex items-center gap-2 text-sm text-neutral-700">
                    <input type="checkbox" name="menu_access" value={part.key} defaultChecked={selected.has(part.key)} />
                    {part.label}
                  </label>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <Label className="mt-4">Bloco ADM (para quem não é administrador)</Label>
      <div className="space-y-1 rounded-md border border-neutral-200 p-3">
        {AREA_ITEMS.map((item) => (
          <label key={item.key} className="flex items-center gap-2 text-sm text-neutral-700">
            <input type="checkbox" name="menu_access" value={item.key} defaultChecked={selected.has(item.key)} />
            {item.label}
          </label>
        ))}
      </div>
      <p className="mt-1 text-xs text-neutral-500">
        Usuários, Setores, Importar ERP e Produtos ERP aparecem só para administradores. Administradores veem todo o bloco ADM.
      </p>
    </div>
  );
}
