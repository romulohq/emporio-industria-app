import { describe, expect, it } from "vitest";
import { MENU_KEYS, allowedMenus } from "@/lib/nav/menu";

describe("menus liberados por pessoa", () => {
  it("sem a lista, a pessoa vê todos os menus", () => {
    expect(allowedMenus(undefined)).toEqual(MENU_KEYS);
    expect(allowedMenus(null)).toEqual(MENU_KEYS);
  });

  it("devolve só os menus escolhidos, na ordem do menu lateral", () => {
    expect(allowedMenus(["pedidos", "dashboard", "estoque"])).toEqual(["dashboard", "estoque", "pedidos"]);
  });

  it("ignora chaves desconhecidas e aceita lista vazia", () => {
    expect(allowedMenus(["admin", "produtos"])).toEqual(["produtos"]);
    expect(allowedMenus([])).toEqual([]);
  });
});
