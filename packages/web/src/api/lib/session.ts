import { SignJWT, jwtVerify } from "jose";
import { and, eq } from "drizzle-orm";
import { db } from "../database";
import type { Role } from "../shared/constants";
import { users } from "../database/schema";

export const COOKIE_NAME = "rz_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 7;

function secret() {
  const s = process.env.JWT_SECRET || process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("JWT_SECRET não definido");
  return new TextEncoder().encode(s);
}

export async function signSession(userId: number, sessionVersion: number) {
  return new SignJWT({ uid: userId, sv: sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_SECONDS}s`)
    .sign(secret());
}

function readCookie(header: string | null, name: string) {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export function tokenFromHeaders(headers: Headers) {
  const auth = headers.get("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7);
  return readCookie(headers.get("cookie"), COOKIE_NAME);
}

export type SessionUser = {
  id: number;
  name: string;
  username: string;
  role: Role;
};

export async function userFromHeaders(headers: Headers): Promise<SessionUser | null> {
  const token = tokenFromHeaders(headers);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const uid = Number(payload.uid);
    if (!uid) return null;
    const [u] = await db
      .select({ id: users.id, name: users.name, username: users.username, role: users.role })
      .from(users)
      // Tokens issued before the migration are version 0.
      .where(and(eq(users.id, uid), eq(users.active, true), eq(users.sessionVersion, Number(payload.sv ?? 0))));
    return u ?? null;
  } catch {
    return null;
  }
}

export function sessionCookie(token: string, secure: boolean) {
  const attrs = [
    `${COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${SESSION_SECONDS}`,
    secure ? "Secure" : "",
    secure ? "SameSite=None" : "SameSite=Lax",
    secure ? "Partitioned" : "",
  ].filter(Boolean);
  return attrs.join("; ");
}

export function clearCookie(secure: boolean) {
  return [
    `${COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "Max-Age=0",
    secure ? "Secure; SameSite=None; Partitioned" : "SameSite=Lax",
  ].join("; ");
}
