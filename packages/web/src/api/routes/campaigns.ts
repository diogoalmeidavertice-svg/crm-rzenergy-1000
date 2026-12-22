import { ORPCError } from "@orpc/server";
import { and, desc, eq, isNotNull, isNull, ne, notExists, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import { energyCampaigns as table } from "../database/schema";
import { isPdf, MAX_PDF_BYTES, privatePdfStorage, validPdfName } from "../lib/private-pdfs";
import { adminOnly, authed } from "../middleware/auth";
import { campaignCatalog, emptyReview, isCampaignB, isTriReference, portugalDate, publicationError, reviewSchema } from "../shared/campaigns";

const target = z.object({ id: z.uuid() });
const stage = (id: string) => `rz-campaign-pdfs/stage/${id}`;
const storageError = () => new ORPCError("SERVICE_UNAVAILABLE", { message: "O armazenamento de fichas não está disponível. Tente novamente." });
const conflict = () => new ORPCError("CONFLICT", { message: "A ficha foi alterada. Atualize a página antes de continuar." });
const duplicateDual = () => new ORPCError("CONFLICT", { message: "Já existe uma campanha de gás residencial publicada marcada como Dual. Retire a marcação ou arquive essa campanha antes de marcar outra." });
const missing = () => new ORPCError("NOT_FOUND", { message: "Ficha não encontrada." });
const adminWrite = adminOnly.use(({ context, next }) => {
  const site = context.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") throw new ORPCError("FORBIDDEN");
  return next();
});
const find = async (id: string) => {
  const [row] = await db.select().from(table).where(eq(table.id, id));
  if (!row) throw missing();
  return row;
};

export const campaigns = {
  catalog: authed.handler(async () => {
    const rows = await db.select({ id: table.id, review: table.review }).from(table).where(and(eq(table.state, "published"), isNotNull(table.objectKey)));
    return campaignCatalog(rows);
  }),
  list: authed.handler(async ({ context }) => {
    const admin = context.user.role === "admin";
    const rows = await db.select().from(table).where(admin ? undefined : and(ne(table.state, "draft"), isNotNull(table.objectKey))).orderBy(desc(table.createdAt));
    return { today: portugalDate(), items: rows.map(({ objectKey, evidence, ...row }) => ({ ...row, review: { ...row.review, campaignB: isCampaignB(row.review) }, ready: Boolean(objectKey), evidence: admin ? evidence : "" })) };
  }),
  prepare: adminWrite.input(z.object({ filename: z.string().trim().refine(validPdfName, "Selecione um PDF com um nome válido."), size: z.number().int().min(5).max(MAX_PDF_BYTES) })).handler(async ({ input }) => {
    const id = crypto.randomUUID();
    let url: string;
    try { url = await privatePdfStorage().uploadUrl(stage(id), input.size); } catch { throw storageError(); }
    await db.insert(table).values({ ...input, id, review: { ...emptyReview, detectedTri: isTriReference(input.filename) }, createdAt: new Date().toISOString() });
    return { id, url };
  }),
  finish: adminWrite.input(target).handler(async ({ input }) => {
    const row = await find(input.id);
    if (row.objectKey) return;
    const key = `rz-campaign-pdfs/files/${crypto.randomUUID()}`;
    let store: ReturnType<typeof privatePdfStorage>;
    let data: Uint8Array;
    try { store = privatePdfStorage(); data = await store.read(stage(row.id), row.size); }
    catch { throw new ORPCError("BAD_REQUEST", { message: "Não foi possível validar o PDF carregado." }); }
    if (!isPdf(data)) throw new ORPCError("BAD_REQUEST", { message: "O ficheiro não é um PDF válido." });
    try { await store.save(key, data); } catch { throw storageError(); }
    const [updated] = await db.update(table).set({ objectKey: key }).where(and(eq(table.id, row.id), isNull(table.objectKey), eq(table.state, "draft"))).returning({ id: table.id });
    if (!updated) { await store.remove(key).catch(() => {}); if (!(await find(row.id)).objectKey) throw conflict(); }
    await store.remove(stage(row.id)).catch(() => {});
  }),
  save: adminWrite.input(target.extend({ review: reviewSchema, evidence: z.string().max(20000), revision: z.number().int().nonnegative(), publish: z.boolean(), confirmed: z.boolean() })).handler(async ({ input }) => {
    const row = await find(input.id);
    const editingPublished = row.state === "published";
    if (!row.objectKey || row.state === "archived" || editingPublished && !input.publish || row.revision !== input.revision) throw conflict();
    const review = { ...input.review, campaignB: isCampaignB(input.review), detectedTri: input.review.detectedTri || row.review.detectedTri || isTriReference(input.review.ref) };
    if (input.publish) {
      const problem = publicationError(review);
      if (!input.confirmed || problem) throw new ORPCError("BAD_REQUEST", { message: problem ?? (editingPublished ? "Confirme a revisão da ficha antes de guardar." : "Confirme a revisão da ficha antes de publicar.") });
      const [existing] = await db.select({ id: table.id }).from(table).where(and(eq(table.state, "published"), eq(table.ref, review.ref), ne(table.id, row.id)));
      if (existing) throw new ORPCError("CONFLICT", { message: "Já existe outra ficha publicada com esta referência." });
    }
    // Keep the uniqueness check and publication in the same SQLite write statement.
    const dualGuard = input.publish && review.dualGas ? notExists(
      db.select({ id: table.id }).from(table).where(and(eq(table.state, "published"), ne(table.id, row.id), sql`json_extract(${table.review}, '$.dualGas') = 1`)),
    ) : undefined;
    try {
      const [updated] = await db.update(table).set({ review, evidence: input.evidence, ref: review.ref, revision: row.revision + 1,
        ...(input.publish && !editingPublished ? { state: "published" as const, publishedAt: new Date().toISOString() } : {}),
      }).where(and(eq(table.id, row.id), eq(table.state, row.state), eq(table.revision, input.revision), dualGuard)).returning({ id: table.id, revision: table.revision });
      if (!updated) {
        const latest = await find(row.id);
        if (dualGuard && latest.revision === row.revision && latest.state === row.state) throw duplicateDual();
        throw conflict();
      }
      return updated;
    } catch (e) {
      if (String(e).includes("UNIQUE constraint")) throw new ORPCError("CONFLICT", { message: "Já existe uma ficha publicada com esta referência." });
      throw e;
    }
  }),
  removeDraft: adminWrite.input(target.extend({ revision: z.number().int().nonnegative() })).handler(async ({ input }) => {
    const [row] = await db.delete(table).where(and(eq(table.id, input.id), eq(table.state, "draft"), eq(table.revision, input.revision))).returning({ objectKey: table.objectKey });
    if (!row) throw conflict();
    // Revoke CRM access first, without deleting the PDF of a concurrent publication.
    try {
      const store = privatePdfStorage();
      const keys = [stage(input.id), ...(row.objectKey ? [row.objectKey] : [])];
      const cleanup = await Promise.allSettled(keys.map(key => store.remove(key)));
      if (cleanup.some(result => result.status === "rejected")) console.warn("[campaigns] draft PDF cleanup incomplete", input.id);
    } catch { console.warn("[campaigns] draft PDF cleanup unavailable", input.id); }
  }),
  archive: adminWrite.input(target).handler(async ({ input }) => {
    const [row] = await db.update(table).set({ state: "archived" }).where(and(eq(table.id, input.id), eq(table.state, "published"))).returning({ id: table.id });
    if (!row) throw conflict();
  }),
  download: authed.input(target.extend({ inline: z.boolean().optional() })).handler(async ({ input, context }) => {
    const row = await find(input.id);
    if (!row.objectKey || row.state === "draft" && context.user.role !== "admin") throw missing();
    try { return { url: await privatePdfStorage().downloadUrl(row.objectKey, row.filename, input.inline) }; } catch { throw storageError(); }
  }),
};
