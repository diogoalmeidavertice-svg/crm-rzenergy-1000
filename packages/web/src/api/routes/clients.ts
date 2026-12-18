import { ORPCError } from "@orpc/server";
import { and, asc, count, desc, eq, inArray, isNull, like, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import * as T from "../database/schema";
import { adminOnly, authed } from "../middleware/auth";
import type { SessionUser } from "../lib/session";
import { importBatchId } from "../shared/client-import";
import { PAGE_SIZE, SERVICES, STATUSES, type Service } from "../shared/constants";

const clientInput = z.object({
  name: z.string().trim().min(1, "O nome / empresa é obrigatório.").max(200),
  nif: z.string().trim().max(30).default(""),
  phone: z.string().trim().max(40).default(""),
  email: z.string().trim().max(200).default(""),
  address: z.string().trim().max(400).default(""),
  cpe: z.string().trim().max(60).optional(),
  cui: z.string().trim().max(60).optional(),
  potencia: z.string().trim().max(80).optional(),
  escalao: z.string().trim().max(80).optional(),
  services: z.array(z.enum(SERVICES)).default([]),
  consumption: z.string().trim().max(1000).default(""),
  status: z.enum(STATUSES).default("em_espera"),
  ownerId: z.number().int().nullable().optional(),
  notes: z.string().max(5000).default(""),
});

const serialize = (s: string[]) => SERVICES.filter((x) => s.includes(x)).join(",");
const parseServices = (s: string) => (s ? s.split(",").filter(Boolean) : []) as Service[];

export function clientOwnerScope(user: SessionUser) {
  return user.role === "admin" ? undefined : eq(T.clients.ownerId, user.id);
}

export function clientScope(user: SessionUser) {
  const owner = clientOwnerScope(user);
  return user.role === "call_center" ? or(owner, eq(T.clients.createdById, user.id)) : owner;
}

/** Garante que o utilizador pode aceder ao cliente; devolve-o. */
export async function getAccessibleClient(user: SessionUser, id: number, { ownedOnly = false } = {}) {
  const [c] = await db.select().from(T.clients).where(eq(T.clients.id, id));
  if (!c) throw new ORPCError("NOT_FOUND", { message: "Cliente não encontrado." });
  const canReadAsCreator = !ownedOnly && user.role === "call_center" && c.createdById === user.id;
  if (user.role !== "admin" && c.ownerId !== user.id && !canReadAsCreator)
    throw new ORPCError("FORBIDDEN", { message: "Sem acesso a este cliente." });
  return c;
}

async function assertUser(id: number) {
  const [u] = await db.select({ id: T.users.id }).from(T.users).where(eq(T.users.id, id));
  if (!u) throw new ORPCError("BAD_REQUEST", { message: "Comercial inválido." });
}

async function deleteClients(ids: number[]) {
  const uniqueIds = [...new Set(ids)];
  return db.transaction(async (tx) => {
    let deleted = 0;
    for (let i = 0; i < uniqueIds.length; i += 100) {
      const batch = uniqueIds.slice(i, i + 100);
      await tx.delete(T.reports).where(inArray(T.reports.clientId, batch));
      await tx.update(T.events).set({ clientId: null }).where(inArray(T.events.clientId, batch));
      // Remove the attachment records before deleting the client, even if SQLite FK enforcement is off.
      await tx.delete(T.clientPdfs).where(inArray(T.clientPdfs.clientId, batch));
      const rows = await tx.delete(T.clients).where(inArray(T.clients.id, batch)).returning({ id: T.clients.id });
      deleted += rows.length;
    }
    return { ok: true, deleted };
  });
}

export const clients = {
  list: authed
    .input(
      z.object({
        search: z.string().trim().max(100).default(""),
        status: z.enum(STATUSES).nullable().default(null),
        service: z.enum(SERVICES).nullable().default(null),
        unassigned: z.boolean().optional(),
        ownerId: z.number().int().positive().optional(),
        importBatchId: importBatchId.optional(),
        page: z.number().int().min(1).default(1),
      }),
    )
    .handler(async ({ input, context }) => {
      const conds: SQL[] = [];
      const scope = clientScope(context.user);
      if (scope) conds.push(scope);
      if (input.importBatchId && context.user.role !== "admin")
        throw new ORPCError("FORBIDDEN", { message: "Sem permissão para consultar bases importadas." });
      if (context.user.role === "admin") {
        if (input.importBatchId) conds.push(eq(T.clients.importBatchId, input.importBatchId));
        if (input.unassigned) conds.push(isNull(T.clients.ownerId));
        else if (input.ownerId !== undefined) conds.push(eq(T.clients.ownerId, input.ownerId));
      }
      if (input.search) {
        const q = `%${input.search}%`;
        conds.push(
          or(
            like(T.clients.name, q),
            like(T.clients.nif, q),
            like(T.clients.phone, q),
            like(T.clients.email, q),
          )!,
        );
      }
      if (input.status) conds.push(eq(T.clients.status, input.status));
      if (input.service) conds.push(like(T.clients.services, `%${input.service}%`));
      const where = conds.length ? and(...conds) : undefined;
      const [row] = await db.select({ total: count() }).from(T.clients).where(where);
      const total = row?.total ?? 0;
      const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const page = Math.min(input.page, pages);
      const rows = await db
        .select({
          id: T.clients.id,
          name: T.clients.name,
          nif: T.clients.nif,
          phone: T.clients.phone,
          email: T.clients.email,
          services: T.clients.services,
          status: T.clients.status,
          ownerId: T.clients.ownerId,
          ownerName: T.users.name,
        })
        .from(T.clients)
        .leftJoin(T.users, eq(T.users.id, T.clients.ownerId))
        .where(where)
        .orderBy(asc(T.clients.name), asc(T.clients.id))
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE);
      return {
        items: rows.map((r) => ({
          ...r,
          services: parseServices(r.services),
          ownerName: context.user.role === "admin" ? r.ownerName : null,
        })),
        total,
        page,
        pages,
      };
    }),

  /** Lista leve para seletores (respeita permissões). */
  options: authed.handler(async ({ context }) => {
    const cols = {
      id: T.clients.id,
      name: T.clients.name,
      ownerId: T.clients.ownerId,
      status: T.clients.status,
    };
    if (context.user.role === "admin")
      return db.select(cols).from(T.clients).orderBy(asc(T.clients.name));
    return db
      .select(cols)
      .from(T.clients)
      .where(clientScope(context.user))
      .orderBy(asc(T.clients.name));
  }),

  get: authed.input(z.object({ id: z.number().int() })).handler(async ({ input, context }) => {
    const c = await getAccessibleClient(context.user, input.id);
    const history = await db
      .select({ report: T.reports })
      .from(T.reports)
      .innerJoin(T.clients, eq(T.clients.id, T.reports.clientId))
      .where(and(eq(T.reports.clientId, c.id), clientOwnerScope(context.user)))
      .orderBy(desc(T.reports.createdAt), desc(T.reports.id));
    return { ...c, services: parseServices(c.services), reports: history.map(({ report }) => report) };
  }),

  create: authed.input(clientInput).handler(async ({ input, context }) => {
    let ownerId: number | null = context.user.id;
    if (context.user.role !== "comercial") {
      ownerId = input.ownerId ?? null;
      if (context.user.role === "call_center") {
        const [assignee] = ownerId ? await db.select({ role: T.users.role }).from(T.users).where(eq(T.users.id, ownerId)) : [];
        if (!assignee || (assignee.role === "call_center" && ownerId !== context.user.id))
          throw new ORPCError("BAD_REQUEST", { message: "Escolha um responsável para o cliente." });
      }
      if (ownerId) await assertUser(ownerId);
    }
    const [c] = await db
      .insert(T.clients)
      .values({ ...input, services: serialize(input.services), ownerId, createdById: context.user.id })
      .returning({ id: T.clients.id });
    return c!;
  }),

  update: authed
    .input(clientInput.extend({ id: z.number().int() }))
    .handler(async ({ input, context }) => {
      const existing = await getAccessibleClient(context.user, input.id, { ownedOnly: true });
      let ownerId = existing.ownerId;
      if (context.user.role === "admin" && input.ownerId !== undefined) {
        ownerId = input.ownerId;
        if (ownerId) await assertUser(ownerId);
      }
      const { id, ...data } = input;
      const [updated] = await db
        .update(T.clients)
        .set({ ...data, services: serialize(data.services), ownerId, updatedAt: new Date() })
        .where(and(eq(T.clients.id, id), clientOwnerScope(context.user)))
        .returning({ id: T.clients.id });
      if (!updated) throw new ORPCError("FORBIDDEN", { message: "Sem acesso a este cliente." });
      return { ok: true };
    }),

  delete: adminOnly.input(z.object({ id: z.number().int().positive() }))
    .handler(({ input }) => deleteClients([input.id])),

  deleteSelected: adminOnly.input(z.object({
    ids: z.array(z.number().int().positive()).min(1, "Selecione pelo menos um cliente.").max(1000, "Selecione até 1000 clientes de cada vez."),
  })).handler(({ input }) => deleteClients(input.ids)),

  assign: adminOnly
    .input(
      z.object({
        ids: z.array(z.number().int()).min(1, "Selecione pelo menos um cliente."),
        ownerId: z.number().int(),
      }),
    )
    .handler(async ({ input }) => {
      await assertUser(input.ownerId);
      await db
        .update(T.clients)
        .set({ ownerId: input.ownerId, updatedAt: new Date() })
        .where(inArray(T.clients.id, input.ids));
      return { ok: true, count: input.ids.length };
    }),
};
