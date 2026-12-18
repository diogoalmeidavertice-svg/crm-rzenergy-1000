import { ORPCError } from "@orpc/server";
import bcrypt from "bcryptjs";
import { and, asc, count, eq, exists, isNotNull, like, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { db } from "../database";
import * as T from "../database/schema";
import { adminOnly, authed } from "../middleware/auth";
import { ROLES } from "../shared/constants";

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "O utilizador deve ter pelo menos 3 caracteres.")
  .regex(/^[a-z0-9._-]+$/, "O utilizador só pode ter letras, números, . _ -");
const passwordSchema = z.string().min(6, "A palavra-passe deve ter pelo menos 6 caracteres.");

export const users = {
  /** Lista para seletores. Comercial só recebe o próprio. */
  options: authed.handler(async ({ context }) => {
    if (context.user.role === "comercial")
      return [{ id: context.user.id, name: context.user.name, role: context.user.role }];
    return db
      .select({ id: T.users.id, name: T.users.name, role: T.users.role })
      .from(T.users)
      .orderBy(asc(T.users.name));
  }),

  list: adminOnly.handler(async () => {
    const rows = await db
      .select({
        id: T.users.id,
        name: T.users.name,
        username: T.users.username,
        role: T.users.role,
        active: T.users.active,
        createdAt: T.users.createdAt,
      })
      .from(T.users)
      .orderBy(asc(T.users.name));
    const counts = await db
      .select({ ownerId: T.clients.ownerId, n: count() })
      .from(T.clients)
      .where(isNotNull(T.clients.ownerId))
      .groupBy(T.clients.ownerId);
    const map = new Map(counts.map((c) => [c.ownerId, c.n]));
    return rows.map((r) => ({ ...r, clientCount: map.get(r.id) ?? 0 }));
  }),

  create: adminOnly
    .input(
      z.object({
        name: z.string().trim().min(1, "Indique o nome."),
        username: usernameSchema,
        password: passwordSchema,
        role: z.enum(ROLES),
      }),
    )
    .handler(async ({ input }) => {
      const [exists] = await db
        .select({ id: T.users.id })
        .from(T.users)
        .where(eq(T.users.username, input.username));
      if (exists)
        throw new ORPCError("CONFLICT", { message: "Já existe um utilizador com esse nome." });
      const passwordHash = await bcrypt.hash(input.password, 10);
      const [u] = await db
        .insert(T.users)
        .values({ name: input.name, username: input.username, passwordHash, role: input.role })
        .returning({ id: T.users.id });
      return u!;
    }),

  updateAccess: adminOnly
    .input(z.object({ id: z.number().int(), role: z.enum(ROLES), active: z.boolean() }))
    .handler(async ({ input, context }) => {
      if (input.id === context.user.id)
        throw new ORPCError("BAD_REQUEST", { message: "Não pode alterar o acesso da sua própria conta." });
      // Recheck the acting admin in the update, so two simultaneous edits cannot deactivate both admins.
      const actor = alias(T.users, "actor");
      const canUpdate = () => db.select({ id: actor.id }).from(actor)
        .where(and(eq(actor.id, context.user.id), eq(actor.role, "admin"), eq(actor.active, true)));
      const [updated] = await db
        .update(T.users)
        .set({
          role: input.role,
          active: input.active,
          sessionVersion: input.active
            ? T.users.sessionVersion
            : sql<number>`${T.users.sessionVersion} + ${T.users.active}`,
        })
        .where(and(eq(T.users.id, input.id), exists(canUpdate())))
        .returning({ id: T.users.id });
      if (!updated) {
        if (!(await canUpdate()).length) throw new ORPCError("FORBIDDEN", { message: "Sem permissão para esta ação." });
        throw new ORPCError("NOT_FOUND", { message: "Utilizador não encontrado." });
      }
      return { ok: true };
    }),

  resetPassword: adminOnly
    .input(z.object({ id: z.number().int(), password: passwordSchema }))
    .handler(async ({ input }) => {
      const passwordHash = await bcrypt.hash(input.password, 10);
      const r = await db
        .update(T.users)
        .set({ passwordHash })
        .where(eq(T.users.id, input.id))
        .returning({ id: T.users.id });
      if (!r.length) throw new ORPCError("NOT_FOUND", { message: "Utilizador não encontrado." });
      return { ok: true };
    }),

  delete: adminOnly
    .input(z.object({ id: z.number().int() }))
    .handler(async ({ input, context }) => {
      if (input.id === context.user.id)
        throw new ORPCError("BAD_REQUEST", { message: "Não pode apagar a sua própria conta." });
      await db.transaction(async (tx) => {
        const { id } = input;
        await tx.update(T.clients).set({ ownerId: null }).where(eq(T.clients.ownerId, id));
        await tx.delete(T.events).where(eq(T.events.ownerId, id));
        // Private conversations do not survive account deletion. General posts retain the displayed author name.
        await tx.delete(T.chatMessages).where(and(isNotNull(T.chatMessages.recipientId),
          or(eq(T.chatMessages.senderId, id), eq(T.chatMessages.recipientId, id))));
        await tx.delete(T.chatReads).where(or(eq(T.chatReads.userId, id),
          like(T.chatReads.room, `dm:${id}:%`), like(T.chatReads.room, `dm:%:${id}`)));
        await tx.delete(T.users).where(eq(T.users.id, id));
      });
      return { ok: true };
    }),

  transferClients: adminOnly
    .input(z.object({ fromId: z.number().int(), toId: z.number().int() }))
    .handler(async ({ input }) => {
      if (input.fromId === input.toId)
        throw new ORPCError("BAD_REQUEST", { message: "Escolha comerciais diferentes." });
      const [to] = await db.select({ id: T.users.id }).from(T.users).where(eq(T.users.id, input.toId));
      if (!to)
        throw new ORPCError("NOT_FOUND", { message: "Comercial de destino não encontrado." });
      const moved = await db
        .update(T.clients)
        .set({ ownerId: input.toId, updatedAt: new Date() })
        .where(eq(T.clients.ownerId, input.fromId))
        .returning({ id: T.clients.id });
      return { moved: moved.length };
    }),
};
