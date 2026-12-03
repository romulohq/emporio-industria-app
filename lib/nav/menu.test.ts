import { describe, expect, it } from "vitest";
import { MENU_KEYS, allowedAreas, allowedMenus } from "@/lib/nav/menu";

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

describe("áreas do ADM liberadas", () => {
  it("administradores têm todas", () => {
    expect(allowedAreas([], true)).toEqual(["lojas", "rotas"]);
  });

  it("quem não é administrador só tem as marcadas", () => {
    expect(allowedAreas(["pedidos", "rotas"], false)).toEqual(["rotas"]);
    expect(allowedAreas(undefined, false)).toEqual([]);
  });
});
