import { describe, expect, it } from "vitest";
import { MENU_KEYS, allowedAreas, allowedCompras, allowedMenus, normalizeMenuAccess } from "@/lib/nav/menu";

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

describe("partes do Compras", () => {
  it("administradores e quem não tem a lista veem as duas", () => {
    expect(allowedCompras([], true)).toEqual(["compras-materias", "compras-hortifrut"]);
    expect(allowedCompras(undefined, false)).toEqual(["compras-materias", "compras-hortifrut"]);
  });

  it("os demais só têm as marcadas", () => {
    expect(allowedCompras(["compras", "compras-materias"], false)).toEqual(["compras-materias"]);
    expect(allowedCompras(["compras"], false)).toEqual([]);
  });

  it("ao salvar: sem Compras tira as partes; com Compras e nenhuma parte, dá as duas", () => {
    expect(normalizeMenuAccess(["pedidos", "compras-hortifrut"])).toEqual(["pedidos"]);
    expect(normalizeMenuAccess(["compras", "pedidos"])).toEqual(["compras", "pedidos", "compras-materias", "compras-hortifrut"]);
    expect(normalizeMenuAccess(["compras", "compras-hortifrut"])).toEqual(["compras", "compras-hortifrut"]);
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
