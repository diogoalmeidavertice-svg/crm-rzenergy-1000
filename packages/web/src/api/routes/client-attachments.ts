import { ORPCError } from "@orpc/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import { clientPdfs as pdfs, clients } from "../database/schema";
import { isPdf, MAX_PDF_BYTES, MAX_PDFS, privatePdfStorage, validPdfName } from "../lib/private-pdfs";
import { authed } from "../middleware/auth";

const clientId = z.number().int().positive();
const target = z.object({ clientId, id: z.uuid() });
const missing = () => new ORPCError("NOT_FOUND", { message: "Anexo não encontrado." });
const storageError = () => new ORPCError("SERVICE_UNAVAILABLE", { message: "Não foi possível aceder ao armazenamento dos PDFs. Tente novamente." });
const sameOrigin = authed.use(({ context, next }) => {
  const site = context.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") throw new ORPCError("FORBIDDEN");
  return next();
});
const owned = (id: number, owner: number) => db.select({ id: clients.id }).from(clients).where(and(eq(clients.id, id), eq(clients.ownerId, owner)));
async function requireOwner(id: number, owner: number) {
  if (!(await owned(id, owner))[0]) throw new ORPCError("FORBIDDEN", { message: "Só pode gerir anexos de fichas que lhe estão atribuídas." });
}
const stage = (id: string) => `rz-client-pdfs/stage/${id}`;
async function find(input: z.infer<typeof target>, owner: number) {
  const [row] = await db.select({ pdf: pdfs }).from(pdfs).innerJoin(clients, eq(clients.id, pdfs.clientId))
    .where(and(eq(pdfs.clientId, input.clientId), eq(pdfs.id, input.id), eq(clients.ownerId, owner)));
  if (!row) throw missing();
  return row.pdf;
}

export const clientAttachments = {
  list: authed.input(z.object({ clientId })).handler(async ({ input, context }) => {
    await requireOwner(input.clientId, context.user.id);
    const rows = await db.select({ id: pdfs.id, name: pdfs.name, size: pdfs.size, objectKey: pdfs.objectKey }).from(pdfs)
      .innerJoin(clients, eq(clients.id, pdfs.clientId)).where(and(eq(pdfs.clientId, input.clientId), eq(clients.ownerId, context.user.id))).orderBy(pdfs.slot);
    return rows.map(({ id, name, size, objectKey }) => ({ id, name, size, ready: Boolean(objectKey) }));
  }),
  prepare: sameOrigin.input(z.object({ clientId, name: z.string().trim().refine(validPdfName, "Selecione um PDF com um nome válido."), size: z.number().int().min(5).max(MAX_PDF_BYTES) })).handler(async ({ input, context }) => {
    await requireOwner(input.clientId, context.user.id);
    const id = crypto.randomUUID();
    let url: string;
    try { url = await privatePdfStorage().uploadUrl(stage(id), input.size); } catch { throw storageError(); }
    for (let slot = 1; slot <= MAX_PDFS; slot++) {
      const [row] = await db.insert(pdfs).values({ ...input, id, slot }).onConflictDoNothing().returning({ id: pdfs.id });
      if (row) return { id, url };
    }
    throw new ORPCError("BAD_REQUEST", { message: "A ficha já tem 3 anexos. Remova um antes de adicionar outro." });
  }),
  finish: sameOrigin.input(target).handler(async ({ input, context }) => {
    const pdf = await find(input, context.user.id);
    if (pdf.objectKey) return;
    const key = `rz-client-pdfs/files/${crypto.randomUUID()}`;
    let store: ReturnType<typeof privatePdfStorage>;
    let data: Uint8Array;
    try { store = privatePdfStorage(); data = await store.read(stage(pdf.id), pdf.size); }
    catch { throw new ORPCError("BAD_REQUEST", { message: "Não foi possível validar o ficheiro carregado. Tente anexá-lo novamente." }); }
    if (!isPdf(data)) throw new ORPCError("BAD_REQUEST", { message: "O ficheiro carregado não é um PDF válido." });
    try { await store.save(key, data); } catch { throw storageError(); }
    const [updated] = await db.update(pdfs).set({ objectKey: key }).where(and(eq(pdfs.id, pdf.id), isNull(pdfs.objectKey), eq(pdfs.clientId, owned(input.clientId, context.user.id)))).returning({ id: pdfs.id });
    if (!updated) { await store.remove(key).catch(() => {}); await find(input, context.user.id); return; }
    await store.remove(stage(pdf.id)).catch(() => {});
  }),
  download: authed.input(target).handler(async ({ input, context }) => {
    const pdf = await find(input, context.user.id);
    if (!pdf.objectKey) throw missing();
    try { return { url: await privatePdfStorage().downloadUrl(pdf.objectKey, pdf.name) }; } catch { throw storageError(); }
  }),
  remove: sameOrigin.input(target).handler(async ({ input, context }) => {
    const [removed] = await db.delete(pdfs).where(and(eq(pdfs.id, input.id), eq(pdfs.clientId, owned(input.clientId, context.user.id)))).returning();
    if (!removed) throw missing();
    try { await privatePdfStorage().remove(removed.objectKey ?? stage(removed.id)); }
    catch { console.warn("[client-pdfs] Private object cleanup failed"); }
  }),
};
