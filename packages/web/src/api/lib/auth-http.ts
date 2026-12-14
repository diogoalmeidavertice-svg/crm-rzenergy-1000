import type { Hono } from "hono";
import bcrypt from "bcryptjs";
import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import { users } from "../database/schema";
import { clearCookie, sessionCookie, signSession } from "./session";

const isSecure = (url: string, headers: Headers) =>
  url.startsWith("https://") || headers.get("x-forwarded-proto") === "https";

const setupSchema = z.object({
  name: z.string().trim().min(1, "Indique o nome."),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "O utilizador deve ter pelo menos 3 caracteres.")
    .regex(/^[a-z0-9._-]+$/, "O utilizador só pode ter letras, números, . _ -"),
  password: z.string().min(6, "A palavra-passe deve ter pelo menos 6 caracteres."),
});

const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1),
});

/** Rotas HTTP de sessão (precisam de definir o cookie HttpOnly). */
export function registerAuthRoutes(app: Hono) {
  app.post("/api/session/setup", async (c) => {
    const parsed = setupSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message }, 400);
    const n = (await db.select({ n: count() }).from(users))[0]?.n ?? 0;
    if (n > 0) return c.json({ error: "A conta de Administrador já foi criada." }, 409);
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const [u] = await db
      .insert(users)
      .values({ name: parsed.data.name, username: parsed.data.username, passwordHash, role: "admin" })
      .returning();
    if (!u) return c.json({ error: "Não foi possível criar a conta." }, 500);
    const token = await signSession(u.id, u.sessionVersion);
    c.header("Set-Cookie", sessionCookie(token, isSecure(c.req.url, c.req.raw.headers)));
    return c.json({ ok: true, token }, 200);
  });

  app.post("/api/session/login", async (c) => {
    const parsed = loginSchema.safeParse(await c.req.json().catch(() => ({})));
    const fail = () => c.json({ error: "Utilizador ou palavra-passe incorretos." }, 401);
    if (!parsed.success) return fail();
    const [u] = await db.select().from(users).where(eq(users.username, parsed.data.username));
    if (!u) return fail();
    const ok = await bcrypt.compare(parsed.data.password, u.passwordHash);
    if (!ok) return fail();
    if (!u.active) return c.json({ error: "Conta inativa. Contacte um administrador." }, 403);
    const token = await signSession(u.id, u.sessionVersion);
    c.header("Set-Cookie", sessionCookie(token, isSecure(c.req.url, c.req.raw.headers)));
    return c.json({ ok: true, token }, 200);
  });

  app.post("/api/session/logout", (c) => {
    c.header("Set-Cookie", clearCookie(isSecure(c.req.url, c.req.raw.headers)));
    return c.json({ ok: true }, 200);
  });
}
