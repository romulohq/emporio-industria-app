import { describe, expect, it } from "vitest";
import {
  createSessionToken,
  hashPassword,
  isValidPassword,
  isValidUsername,
  normalizeUsername,
  parseAppColor,
  readSessionToken,
  sessionMatchesPassword,
  verifyPassword,
} from "@/lib/logistics/driver-auth";

const SECRET = "segredo-de-teste";

describe("senha do motorista", () => {
  it("confere a senha certa e recusa a errada", () => {
    const stored = hashPassword("abc123");
    expect(verifyPassword("abc123", stored)).toBe(true);
    expect(verifyPassword("abc124", stored)).toBe(false);
    expect(verifyPassword("abc123", "lixo")).toBe(false);
  });

  it("a mesma senha gera códigos diferentes", () => {
    expect(hashPassword("abc123")).not.toBe(hashPassword("abc123"));
  });

  it("usuário e senha válidos", () => {
    expect(normalizeUsername("  Carlos.Silva ")).toBe("carlos.silva");
    expect(isValidUsername("carlos.silva")).toBe(true);
    expect(isValidUsername("ab")).toBe(false);
    expect(isValidUsername("com espaço")).toBe(false);
    expect(isValidPassword("12345")).toBe(false);
    expect(isValidPassword("123456")).toBe(true);
  });
});

describe("sessão do motorista", () => {
  const hash = hashPassword("abc123");

  it("lê a sessão que ela mesma criou", () => {
    const token = createSessionToken("driver-1", hash, SECRET);
    const session = readSessionToken(token, SECRET);
    expect(session?.driverId).toBe("driver-1");
    expect(sessionMatchesPassword(session!, hash)).toBe(true);
  });

  it("recusa assinatura alterada, outro segredo e sessão vencida", () => {
    const token = createSessionToken("driver-1", hash, SECRET, 1_000);
    expect(readSessionToken(token.replace("driver-1", "driver-2"), SECRET, 2_000)).toBeNull();
    expect(readSessionToken(token, "outro", 2_000)).toBeNull();
    expect(readSessionToken(token, SECRET, 1_000 + 15 * 3600_000)).toBeNull();
    expect(readSessionToken(undefined, SECRET)).toBeNull();
    expect(readSessionToken("a.b", SECRET)).toBeNull();
  });

  it("trocar a senha derruba a sessão antiga", () => {
    const session = readSessionToken(createSessionToken("driver-1", hash, SECRET), SECRET)!;
    expect(sessionMatchesPassword(session, hashPassword("nova123"))).toBe(false);
  });
});

describe("cor do app", () => {
  it("aceita hexadecimal escuro e recusa o claro demais ou inválido", () => {
    expect(parseAppColor("#14284B")).toBe("#14284b");
    expect(parseAppColor("#ffee00")).toBeNull();
    expect(parseAppColor("azul")).toBeNull();
    expect(parseAppColor(null)).toBeNull();
  });
});
