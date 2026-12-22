import { ORPCError } from "@orpc/server";
import { and, asc, desc, eq, exists, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import { clientSimulations as PDFs, clients, standaloneProposals as Standalone } from "../database/schema";
import { cleanDeletedSimulations } from "../lib/delete-clients";
import { isPdf, MAX_PDF_BYTES, PDF_TYPE, privatePdfStorage, validPdfName } from "../lib/private-pdfs";
import type { SessionUser } from "../lib/session";
import { authed } from "../middleware/auth";
import { clientOwnerScope, getAccessibleClient } from "./clients";

const clientInput = z.object({ clientId: z.number().int().positive() });
const proposalInput = z.object({ clientId: z.number().int().positive().nullable(), id: z.uuid() });
const simulatorType = z.enum(["res-neg", "medem"]);
const pageInput = z.object({ page: z.number().int().min(1).max(1_000_000).default(1) });
const pageSize = 20;
const saveInput = z.object({
  clientId: z.number().int().positive().nullable(),
  simulator: simulatorType,
  pdf: z.file().min(5).max(MAX_PDF_BYTES, "O PDF excede o limite de 2 MB.").mime(PDF_TYPE),
});
const unavailable = () => new ORPCError("SERVICE_UNAVAILABLE", { message: "Não foi possível aceder ao armazenamento dos PDFs. Tente novamente." });
const sameOrigin = authed.use(({ context, next }) => {
  const site = context.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") throw new ORPCError("FORBIDDEN");
  return next();
});

const visibleClient = (clientId: number, user: SessionUser) => and(eq(clients.id, clientId), clientOwnerScope(user));
const standaloneScope = (user: SessionUser) => user.role === "admin" ? undefined : eq(Standalone.ownerId, user.id);
const pageOf = <T>(rows: T[]) => ({ items: rows.slice(0, pageSize), hasMore: rows.length > pageSize });

export const clientSimulations = {
  list: authed.input(clientInput).handler(async ({ input, context }) => {
    await getAccessibleClient(context.user, input.clientId, { ownedOnly: true });
    return db.select({ id: PDFs.id, simulator: PDFs.simulator, name: PDFs.name, createdAt: PDFs.createdAt })
      .from(PDFs).innerJoin(clients, eq(clients.id, PDFs.clientId))
      .where(visibleClient(input.clientId, context.user)).orderBy(desc(PDFs.createdAt), desc(PDFs.id));
  }),
  history: authed.input(pageInput.extend({ simulator: simulatorType })).handler(async ({ input, context }) => {
    const linked = db.select({ id: PDFs.id, name: PDFs.name, createdAt: PDFs.createdAt,
      clientId: sql<number | null>`${PDFs.clientId}`.as("client_id"), clientName: sql<string | null>`${clients.name}`.as("client_name"),
    }).from(PDFs).innerJoin(clients, eq(clients.id, PDFs.clientId))
      .where(and(eq(PDFs.simulator, input.simulator), clientOwnerScope(context.user)));
    const detached = db.select({ id: Standalone.id, name: Standalone.name, createdAt: Standalone.createdAt,
      clientId: sql<number | null>`null`.as("client_id"), clientName: sql<string | null>`null`.as("client_name"),
    }).from(Standalone).where(and(eq(Standalone.simulator, input.simulator), standaloneScope(context.user)));
    const archive = linked.unionAll(detached).as("archive");
    return pageOf(await db.select().from(archive).orderBy(desc(archive.createdAt), desc(archive.id))
      .limit(pageSize + 1).offset((input.page - 1) * pageSize));
  }),
  clientOptions: authed.input(pageInput.extend({ search: z.string().trim().max(100) })).handler(async ({ input, context }) => {
    const term = `%${input.search.replace(/[\\%_]/g, "\\$&")}%`;
    return pageOf(await db.select({ id: clients.id, name: clients.name, nif: clients.nif }).from(clients)
      .where(and(clientOwnerScope(context.user), input.search ? or(
        sql`${clients.name} LIKE ${term} ESCAPE '\\'`, sql`${clients.nif} LIKE ${term} ESCAPE '\\'`,
      ) : undefined)).orderBy(asc(clients.name), asc(clients.id)).limit(pageSize + 1).offset((input.page - 1) * pageSize));
  }),
  save: sameOrigin.input(saveInput).handler(async ({ input: { clientId, simulator, pdf }, context }) => {
    if (clientId !== null) await getAccessibleClient(context.user, clientId, { ownedOnly: true });
    if (!validPdfName(pdf.name)) throw new ORPCError("BAD_REQUEST", { message: "Nome de PDF inválido." });
    const data = await pdf.bytes();
    if (!isPdf(data)) throw new ORPCError("BAD_REQUEST", { message: "O ficheiro não é um PDF válido." });
    const digest = Buffer.from(await crypto.subtle.digest("SHA-256", data)).toString("hex");
    const ownerId = context.user.id;
    const findExisting = () => clientId === null
      ? db.select({ id: Standalone.id }).from(Standalone).where(and(eq(Standalone.ownerId, ownerId), eq(Standalone.simulator, simulator), eq(Standalone.digest, digest)))
      : db.select({ id: PDFs.id }).from(PDFs).innerJoin(clients, eq(clients.id, PDFs.clientId))
        .where(and(visibleClient(clientId, context.user), eq(PDFs.simulator, simulator), eq(PDFs.digest, digest)));
    const [already] = await findExisting();
    if (already) return already;

    const id = crypto.randomUUID();
    const key = `rz-client-simulations/${id}.pdf`;
    let store: ReturnType<typeof privatePdfStorage>;
    try { store = privatePdfStorage(); } catch { throw unavailable(); }
    const discard = () => store.remove(key).catch(() => console.warn("[client-simulations] Private object cleanup failed"));
    try { await store.save(key, data); } catch { await discard(); throw unavailable(); }
    let inserted: { id: string } | undefined;
    try {
      if (clientId === null) {
        [inserted] = await db.insert(Standalone).values({ id, ownerId, simulator, name: pdf.name, digest, objectKey: key, createdAt: new Date() })
          .onConflictDoNothing({ target: [Standalone.ownerId, Standalone.simulator, Standalone.digest] }).returning({ id: Standalone.id });
      } else {
        // Check access in the insert itself: the client can be deleted or reassigned during the upload.
        [inserted] = await db.insert(PDFs).select(db.select({
          id: sql<string>`${id}`, clientId: clients.id, simulator: sql<typeof simulator>`${simulator}`, name: sql<string>`${pdf.name}`,
          digest: sql<string>`${digest}`, objectKey: sql<string>`${key}`, createdAt: sql<Date>`${Date.now()}`,
        }).from(clients).where(visibleClient(clientId, context.user)))
          .onConflictDoNothing({ target: [PDFs.clientId, PDFs.simulator, PDFs.digest] }).returning({ id: PDFs.id });
      }
    } catch (error) {
      // On an ambiguous DB/network failure, don't remove a file that may have been committed.
      const table = clientId === null ? Standalone : PDFs;
      const match = await db.select({ id: table.id }).from(table).where(eq(table.id, id));
      if (!match.length) await discard();
      throw error;
    }
    if (inserted) return inserted;
    await discard();
    const [existing] = await findExisting();
    if (existing) return existing;
    throw new ORPCError("FORBIDDEN", { message: "Já não pode guardar propostas nesta ficha." });
  }),
  remove: sameOrigin.input(proposalInput).handler(async ({ input, context }) => {
    const [removed] = input.clientId === null
      ? await db.delete(Standalone).where(and(eq(Standalone.id, input.id), standaloneScope(context.user)))
        .returning({ key: Standalone.objectKey })
      : await db.delete(PDFs).where(and(eq(PDFs.id, input.id), eq(PDFs.clientId, input.clientId),
        exists(db.select({ id: clients.id }).from(clients).where(visibleClient(input.clientId, context.user))),
      )).returning({ key: PDFs.objectKey });
    if (!removed) throw new ORPCError("NOT_FOUND", { message: "Proposta não encontrada." });
    await cleanDeletedSimulations([removed.key]);
    return { ok: true };
  }),
  download: authed.input(proposalInput).handler(async ({ input, context }) => {
    const [pdf] = input.clientId === null
      ? await db.select({ name: Standalone.name, objectKey: Standalone.objectKey }).from(Standalone)
        .where(and(eq(Standalone.id, input.id), standaloneScope(context.user)))
      : await db.select({ name: PDFs.name, objectKey: PDFs.objectKey }).from(PDFs)
        .innerJoin(clients, eq(clients.id, PDFs.clientId))
        .where(and(visibleClient(input.clientId, context.user), eq(PDFs.id, input.id)));
    if (!pdf) throw new ORPCError("NOT_FOUND", { message: "Proposta não encontrada." });
    try { return { url: await privatePdfStorage().downloadUrl(pdf.objectKey, pdf.name) }; }
    catch { throw unavailable(); }
  }),
};
