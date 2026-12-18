import { describe, expect, it } from "vitest";
import { sameLinkStores, type LinkStore } from "./same-link";

const s = (id: string, name: string, unitId: string | null, active = true): LinkStore => ({ id, name, unitId, active });

describe("sameLinkStores", () => {
  const all = [
    s("1", "EC Oto Aldeota", "osorio"),
    s("2", "EC UFC", "osorio"),
    s("3", "EC Café Fátima", "osorio"),
    s("4", "EDP Kennedy", "osorio"),
    s("5", "EDP Beni", "rui"),
    s("6", "EC Inativa", "osorio", false),
    s("7", "EC Outra Unidade", "rui"),
  ];

  it("café só repete com café, da mesma unidade, ativas e em ordem alfabética", () => {
    expect(sameLinkStores(all[0], all).map((x) => x.name)).toEqual(["EC Café Fátima", "EC UFC"]);
  });

  it("pão só repete com pão da mesma unidade (outro link, outra lista)", () => {
    expect(sameLinkStores(all[3], all)).toEqual([]);
    expect(sameLinkStores(all[4], all)).toEqual([]);
    expect(sameLinkStores(all[3], [...all, s("8", "EDP Guará", "osorio")]).map((x) => x.name)).toEqual(["EDP Guará"]);
  });

  it("loja sem unidade não repete em ninguém", () => {
    expect(sameLinkStores(s("9", "EC X", null), all)).toEqual([]);
  });
});
