import { ORPCError } from "@orpc/server";
import { and, asc, eq, gte, lte, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import * as T from "../database/schema";
import { authed, withoutCallCenter } from "../middleware/auth";
import type { SessionUser } from "../lib/session";
import { CLIENT_CONTACT_TITLE } from "../shared/constants";
import { clientScope, getAccessibleClient } from "./clients";

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const timeRe = /^(\d{2}:\d{2})?$/;

const eventInput = z.object({
  title: z.string().trim().min(1, "Indique o título.").max(200),
  date: z.string().regex(dateRe, "Data inválida."),
  time: z.string().regex(timeRe, "Hora inválida.").default(""),
  clientId: z.number().int().nullable().default(null),
  ownerId: z.number().int().optional(),
  notes: z.string().max(5000).default(""),
});

function scope(user: SessionUser, ownerId?: number | null): SQL | undefined {
  if (user.role === "comercial") return eq(T.events.ownerId, user.id);
  return ownerId ? eq(T.events.ownerId, ownerId) : undefined;
}

const selectEvent = {
  id: T.events.id,
  title: T.events.title,
  date: T.events.date,
  time: T.events.time,
  clientId: T.events.clientId,
  clientName: T.clients.name,
  ownerId: T.events.ownerId,
  ownerName: T.users.name,
  notes: T.events.notes,
};

function eventColumns(user: SessionUser) {
  if (user.role !== "call_center") return selectEvent;
  const access = clientScope(user);
  return {
    ...selectEvent,
    clientId: sql<number | null>`case when ${access} then ${T.events.clientId} end`,
    clientName: sql<string | null>`case when ${access} then ${T.clients.name} end`,
  };
}

async function resolveOwner(user: SessionUser, ownerId?: number) {
  if (user.role === "comercial") return user.id;
  const id = ownerId ?? user.id;
  const [u] = await db.select({ id: T.users.id }).from(T.users).where(eq(T.users.id, id));
  if (!u) throw new ORPCError("BAD_REQUEST", { message: "Comercial inválido." });
  return id;
}

async function getAccessibleEvent(user: SessionUser, id: number) {
  const [e] = await db.select().from(T.events).where(eq(T.events.id, id));
  if (!e) throw new ORPCError("NOT_FOUND", { message: "Evento não encontrado." });
  if (user.role !== "admin" && e.ownerId !== user.id)
    throw new ORPCError("FORBIDDEN", { message: "Sem acesso a este evento." });
  return e;
}

async function checkClient(user: SessionUser, clientId: number | null) {
  if (!clientId) return;
  await getAccessibleClient(user, clientId);
}

export const events = {
  list: authed
    .input(
      z.object({
        from: z.string().regex(dateRe),
        to: z.string().regex(dateRe),
        ownerId: z.number().int().nullable().default(null),
      }),
    )
    .handler(async ({ input, context }) => {
      const conds: SQL[] = [gte(T.events.date, input.from), lte(T.events.date, input.to)];
      const s = scope(context.user, input.ownerId);
      if (s) conds.push(s);
      return db
        .select(eventColumns(context.user))
        .from(T.events)
        .leftJoin(T.clients, eq(T.clients.id, T.events.clientId))
        .leftJoin(T.users, eq(T.users.id, T.events.ownerId))
        .where(and(...conds))
        .orderBy(asc(T.events.date), asc(T.events.time));
    }),

  upcoming: authed
    .input(
      z.object({
        today: z.string().regex(dateRe),
        ownerId: z.number().int().nullable().default(null),
      }),
    )
    .handler(async ({ input, context }) => {
      const conds: SQL[] = [gte(T.events.date, input.today)];
      const s = scope(context.user, input.ownerId);
      if (s) conds.push(s);
      return db
        .select(eventColumns(context.user))
        .from(T.events)
        .leftJoin(T.clients, eq(T.clients.id, T.events.clientId))
        .leftJoin(T.users, eq(T.users.id, T.events.ownerId))
        .where(and(...conds))
        .orderBy(asc(T.events.date), asc(T.events.time), asc(T.events.id))
        .limit(8);
    }),

  create: authed.input(eventInput).handler(async ({ input, context }) => {
    const ownerId = await resolveOwner(context.user, input.ownerId);
    await checkClient(context.user, input.clientId);
    const [e] = await db
      .insert(T.events)
      .values({ ...input, ownerId })
      .returning({ id: T.events.id });
    return e!;
  }),

  scheduleContact: authed
    .input(z.object({
      clientId: z.number().int().positive(),
      date: z.iso.date("Data inválida."),
      time: z.iso.time({ precision: -1, error: "Hora inválida." }),
    }))
    .handler(async ({ input, context }) => {
      const client = await getAccessibleClient(context.user, input.clientId, { ownedOnly: true });
      if (client.ownerId === null) {
        throw new ORPCError("BAD_REQUEST", { message: "Atribua e guarde um responsável na ficha antes de marcar o contacto." });
      }
      const [event] = await db.insert(T.events).values({
        ...input,
        title: CLIENT_CONTACT_TITLE,
        ownerId: client.ownerId,
      }).returning({ id: T.events.id });
      return event!;
    }),

  update: withoutCallCenter
    .input(eventInput.extend({ id: z.number().int() }))
    .handler(async ({ input, context }) => {
      const existing = await getAccessibleEvent(context.user, input.id);
      const ownerId = await resolveOwner(context.user, input.ownerId ?? existing.ownerId);
      await checkClient(context.user, input.clientId);
      const { id, ...data } = input;
      await db
        .update(T.events)
        .set({ ...data, ownerId })
        .where(eq(T.events.id, id));
      return { ok: true };
    }),

  delete: withoutCallCenter.input(z.object({ id: z.number().int() })).handler(async ({ input, context }) => {
    await getAccessibleEvent(context.user, input.id);
    await db.delete(T.events).where(eq(T.events.id, input.id));
    return { ok: true };
  }),
};
