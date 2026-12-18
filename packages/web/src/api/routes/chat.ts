import { ORPCError } from "@orpc/server";
import { and, asc, count, desc, eq, exists, gt, isNull, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import { chatMessages as messages, chatReads as reads, users } from "../database/schema";
import { authed } from "../middleware/auth";
import { CHAT_MAX_LENGTH } from "../shared/chat";

const GENERAL = "general";
const PAGE_SIZE = 50;
const id = z.number().int().positive();
const conversation = z.object({ peerId: id.nullable() });

function roomFor(user: number, peer: number | null) {
  if (peer === null) return GENERAL;
  if (peer === user) throw new ORPCError("BAD_REQUEST", { message: "Escolha outro utilizador." });
  return `dm:${Math.min(user, peer)}:${Math.max(user, peer)}`;
}

export const chat = {
  overview: authed.handler(async ({ context: { user } }) => {
    const [contacts, unread] = await Promise.all([
      db.select({ id: users.id, name: users.name, role: users.role, active: users.active }).from(users)
        .where(and(ne(users.id, user.id), or(eq(users.active, true), exists(
          db.select({ id: messages.id }).from(messages).where(or(
            and(eq(messages.senderId, user.id), eq(messages.recipientId, users.id)),
            and(eq(messages.recipientId, user.id), eq(messages.senderId, users.id)),
          )),
        )))).orderBy(asc(users.name), asc(users.id)),
      db.select({ room: messages.room, total: count() }).from(messages)
        .leftJoin(reads, and(eq(reads.userId, user.id), eq(reads.room, messages.room)))
        .where(and(or(isNull(messages.recipientId), eq(messages.recipientId, user.id)),
          ne(messages.senderId, user.id), gt(messages.id, sql<number>`coalesce(${reads.lastReadId}, 0)`)))
        .groupBy(messages.room),
    ]);
    const totals = new Map(unread.map((row) => [row.room, row.total]));
    const generalUnread = totals.get(GENERAL) ?? 0;
    const people = contacts.map((contact) => ({ ...contact, unread: totals.get(roomFor(user.id, contact.id)) ?? 0 }));
    return { generalUnread, people, totalUnread: people.reduce((total, p) => total + p.unread, generalUnread) };
  }),

  messages: authed.input(conversation.extend({ before: id.optional() }))
    .handler(async ({ input, context: { user } }) => {
      const room = roomFor(user.id, input.peerId);
      const rows = await db.select({ id: messages.id, senderId: messages.senderId, senderName: messages.senderName, body: messages.body, createdAt: messages.createdAt })
        .from(messages).where(and(eq(messages.room, room), input.before ? lt(messages.id, input.before) : undefined))
        .orderBy(desc(messages.id)).limit(PAGE_SIZE + 1);
      const items = rows.slice(0, PAGE_SIZE).reverse();
      return { items, nextBefore: rows.length > PAGE_SIZE ? items[0]!.id : null };
    }),

  send: authed.input(conversation.extend({ body: z.string().trim().min(1, "Escreva uma mensagem.").max(CHAT_MAX_LENGTH, `Limite de ${CHAT_MAX_LENGTH} caracteres.`) }))
    .handler(({ input, context: { user } }) => db.transaction(async (tx) => {
      const room = roomFor(user.id, input.peerId);
      if (input.peerId !== null) {
        const [recipient] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, input.peerId), eq(users.active, true)));
        if (!recipient) throw new ORPCError("NOT_FOUND", { message: "Este utilizador já não está disponível para receber mensagens." });
      }
      const [saved] = await tx.insert(messages).values({ room, senderId: user.id, senderName: user.name, recipientId: input.peerId, body: input.body })
        .returning({ id: messages.id });
      return saved!;
    })),

  markRead: authed.input(conversation.extend({ through: id }))
    .handler(async ({ input, context: { user } }) => {
      const room = roomFor(user.id, input.peerId);
      // Only an existing message in this user's conversation can advance its cursor.
      const [message] = await db.select({ id: messages.id }).from(messages).where(and(eq(messages.room, room), eq(messages.id, input.through)));
      if (!message) throw new ORPCError("NOT_FOUND", { message: "Mensagem não encontrada na conversa." });
      await db.insert(reads).values({ userId: user.id, room, lastReadId: message.id }).onConflictDoUpdate({
        target: [reads.userId, reads.room], set: { lastReadId: sql`max(${reads.lastReadId}, excluded.last_read_id)` },
      });
      return { ok: true };
    }),
};
