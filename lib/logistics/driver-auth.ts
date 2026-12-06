import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Acesso do motorista ao app do celular: usuário e senha próprios (não são usuários do Fabri).
// Funções puras (sem banco nem cookies) para poder testar.

export const SESSION_HOURS = 14;
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 10;

/** Usuário digitado: sem espaços e sem diferença entre maiúsculas e minúsculas. */
export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidUsername(value: string): boolean {
  return /^[a-z0-9._-]{3,30}$/.test(value);
}

export function isValidPassword(value: string): boolean {
  return value.length >= 6 && value.length <= 72;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Marca da senha atual: trocar a senha invalida as sessões abertas com a senha antiga. */
function fingerprint(passwordHash: string): string {
  return createHash("sha256").update(passwordHash).digest("hex").slice(0, 16);
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionToken(driverId: string, passwordHash: string, secret: string, now = Date.now()): string {
  const expires = now + SESSION_HOURS * 3600_000;
  const payload = `${driverId}.${expires}.${fingerprint(passwordHash)}`;
  return `${payload}.${sign(payload, secret)}`;
}

/** Devolve o motorista da sessão, ou null se a assinatura, o prazo ou a marca da senha não conferem. */
export function readSessionToken(token: string | undefined, secret: string, now = Date.now()): { driverId: string; fingerprint: string } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [driverId, expires, fp, signature] = parts;
  const expected = sign(`${driverId}.${expires}.${fp}`, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (!Number.isFinite(Number(expires)) || Number(expires) < now) return null;
  return { driverId, fingerprint: fp };
}

export function sessionMatchesPassword(session: { fingerprint: string }, passwordHash: string): boolean {
  return session.fingerprint === fingerprint(passwordHash);
}

/** Cores permitidas para o app: hexadecimais escuros o bastante para texto branco por cima. */
export function parseAppColor(value: string | null | undefined): string | null {
  if (!value || !/^#[0-9a-fA-F]{6}$/.test(value)) return null;
  const r = parseInt(value.slice(1, 3), 16);
  const g = parseInt(value.slice(3, 5), 16);
  const b = parseInt(value.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance <= 0.6 ? value.toLowerCase() : null;
}

export const DEFAULT_APP_COLOR = "#14284b";

export const APP_COLOR_CHOICES = [
  { value: "#14284b", label: "Azul-marinho" },
  { value: "#6b5be6", label: "Roxo" },
  { value: "#0a8f4e", label: "Verde" },
  { value: "#b3261e", label: "Vermelho" },
  { value: "#1f2937", label: "Grafite" },
  { value: "#0e7490", label: "Petróleo" },
] as const;
