import { ORPCError } from "@orpc/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import { clientImportBatches, clients, users } from "../database/schema";
import { cleanDeletedSimulations, deleteClientRecords } from "../lib/delete-clients";
import { adminOnly } from "../middleware/auth";
import { IMPORT_BATCH_NAME_MAX, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, importAllocation, importBatchId, importRow, type ImportRow } from "../shared/client-import";

const importRows = z.array(importRow).min(1).max(IMPORT_MAX_ROWS);
const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
const identifier = (value: string) => normalize(value).replace(/[\s.()-]+/g, "");
function keysFor(row: Pick<ImportRow, "name" | "nif" | "email" | "phone" | "address" | "cpe" | "cui">) {
  const cpe = identifier(row.cpe);
  const cui = identifier(row.cui);
  if (cpe || cui) return [cpe && `cpe:${cpe}`, cui && `cui:${cui}`].filter(Boolean);
  return [JSON.stringify([normalize(row.name), identifier(row.nif), normalize(row.email), identifier(row.phone), normalize(row.address)])];
}

function validateRows(input: { rows: ImportRow[] }) {
  if (new TextEncoder().encode(JSON.stringify(input)).byteLength > IMPORT_MAX_BYTES)
    throw new ORPCError("BAD_REQUEST", { message: "Os dados excedem 2 MB. Divida o Excel por ficheiros menores." });
  const lines = new Set(input.rows.map(({ line }) => line));
  if (lines.size !== input.rows.length)
    throw new ORPCError("BAD_REQUEST", { message: "O ficheiro contém números de linha repetidos." });
  return lines;
}

async function findDuplicates(store: Pick<typeof db, "select">, rows: ImportRow[]) {
  const existing = await store.select({
    name: clients.name, nif: clients.nif, phone: clients.phone, email: clients.email,
    address: clients.address, cpe: clients.cpe, cui: clients.cui,
  }).from(clients);
  const seen = new Set(existing.flatMap(keysFor));
  const duplicates: number[] = [];
  for (const row of [...rows].sort((a, b) => a.line - b.line)) {
    const keys = keysFor(row);
    if (keys.some((key) => seen.has(key))) duplicates.push(row.line);
    // Detect repeated codes within the file independently of the inclusion choices.
    keys.forEach((key) => seen.add(key));
  }
  return duplicates;
}

export const clientImport = {
  listBatches: adminOnly.handler(() => db.select().from(clientImportBatches)
    .orderBy(desc(clientImportBatches.createdAt), desc(clientImportBatches.id))),
  deleteBatch: adminOnly.input(z.object({ id: importBatchId, mode: z.enum(["keep", "delete"]) }))
    .handler(async ({ input }) => {
      const { deleted, simulationKeys } = await db.transaction(async (tx) => {
        const batchWhere = eq(clientImportBatches.id, input.id);
        const [batch] = await tx.select({ id: clientImportBatches.id }).from(clientImportBatches).where(batchWhere);
        if (!batch) throw new ORPCError("NOT_FOUND", { message: "Base importada não encontrada." });

        const members = eq(clients.importBatchId, input.id);
        let result = { deleted: 0, simulationKeys: [] as string[] };
        if (input.mode === "keep") {
          await tx.update(clients).set({ importBatchId: null }).where(members);
        } else {
          const ids = await tx.select({ id: clients.id }).from(clients).where(members);
          result = await deleteClientRecords(tx, ids.map(({ id }) => id));
        }
        await tx.delete(clientImportBatches).where(batchWhere);
        return result;
      });
      await cleanDeletedSimulations(simulationKeys);
      return { deleted };
    }),
  check: adminOnly.input(z.object({ rows: importRows })).handler(async ({ input }) => {
    validateRows(input);
    const duplicates = await findDuplicates(db, input.rows);
    return { newCount: input.rows.length - duplicates.length, duplicates };
  }),
  import: adminOnly.input(z.object({
    batchName: z.string().trim().min(1, "Indique o nome da base de dados.").max(IMPORT_BATCH_NAME_MAX),
    rows: importRows,
    allocation: importAllocation.optional(),
    checkedDuplicates: z.array(importRow.shape.line).max(IMPORT_MAX_ROWS).optional(),
    includeDuplicates: z.array(importRow.shape.line).max(IMPORT_MAX_ROWS).default([]),
  })).handler(async ({ input, context }) => {
    const lines = validateRows(input);
    const { allocation, checkedDuplicates } = input;
    if (!allocation || !checkedDuplicates)
      throw new ORPCError("BAD_REQUEST", { message: "Atualize a página e verifique os duplicados antes de importar." });
    const included = new Set(input.includeDuplicates);
    const reviewed = new Set(checkedDuplicates);
    if (included.size !== input.includeDuplicates.length || [...included].some((line) => !reviewed.has(line)))
      throw new ORPCError("BAD_REQUEST", { message: "Só pode incluir linhas duplicadas identificadas na pré-visualização." });
    const manual = new Map<number, number>();
    const ownerIds = new Set<number>();
    let requested = 0;
    if (allocation.mode === "all" && allocation.ownerId !== null) ownerIds.add(allocation.ownerId);
    if (allocation.mode === "manual") {
      for (const { line, ownerId } of allocation.assignments) {
        if (!lines.has(line) || manual.has(line))
          throw new ORPCError("BAD_REQUEST", { message: "A seleção contém linhas inválidas ou repetidas." });
        manual.set(line, ownerId);
        ownerIds.add(ownerId);
      }
    }
    if (allocation.mode === "quantity") {
      if (!allocation.quotas.length)
        throw new ORPCError("BAD_REQUEST", { message: "Indique pelo menos um responsável e a respetiva quantidade." });
      for (const quota of allocation.quotas) {
        if (ownerIds.has(quota.ownerId))
          throw new ORPCError("BAD_REQUEST", { message: "Indique apenas uma quantidade por responsável." });
        ownerIds.add(quota.ownerId);
        requested += quota.count;
      }
      if (requested > input.rows.length)
        throw new ORPCError("BAD_REQUEST", { message: "As quantidades ultrapassam o número de clientes no ficheiro." });
    }

    // Keep duplicate checking and writes in one transaction, including concurrent imports.
    return db.transaction(async (tx) => {
      const ownerNames = new Map<number, string>();
      const ids = [...ownerIds];
      for (let i = 0; i < ids.length; i += 100) {
        const available = await tx.select({ id: users.id, name: users.name }).from(users)
          .where(and(eq(users.active, true), inArray(users.id, ids.slice(i, i + 100))));
        for (const { id, name } of available) ownerNames.set(id, name);
      }
      if (ownerNames.size !== ids.length)
        throw new ORPCError("BAD_REQUEST", { message: "Um dos responsáveis selecionados já não está disponível." });
      const duplicates = await findDuplicates(tx, input.rows);
      if (checkedDuplicates.length !== duplicates.length || duplicates.some((line, i) => checkedDuplicates[i] !== line))
        throw new ORPCError("CONFLICT", { message: "As linhas duplicadas mudaram. Verifique os duplicados novamente antes de importar." });
      const skipped = duplicates.filter((line) => !included.has(line));
      const skippedLines = new Set(skipped);
      const eligible = input.rows.filter((row) => !skippedLines.has(row.line)).sort((a, b) => a.line - b.line);
      if (requested > eligible.length)
        throw new ORPCError("BAD_REQUEST", { message: `Só há ${eligible.length} linhas a importar para ${requested} atribuições. Ajuste as quantidades.` });
      if (!eligible.length)
        throw new ORPCError("BAD_REQUEST", { message: "Não há linhas para importar. Se quiser, marque os duplicados que pretende incluir." });
      const batch = { id: crypto.randomUUID(), name: input.batchName };
      await tx.insert(clientImportBatches).values({ ...batch, importedCount: eligible.length });
      const values: (typeof clients.$inferInsert)[] = [];
      const quotas = allocation.mode === "quantity" ? allocation.quotas : [];
      let quotaIndex = 0;
      let remaining = quotas[0]?.count ?? 0;
      let unassigned = 0;
      const assigned = new Map<number, number>();
      for (const { line, ...row } of eligible) {
        const services = [row.cpe && "eletricidade", row.cui && "gas"].filter(Boolean).join(",");
        let ownerId = allocation.mode === "all" ? allocation.ownerId : manual.get(line) ?? null;
        if (quotaIndex < quotas.length) {
          ownerId = quotas[quotaIndex].ownerId;
          if (--remaining === 0) remaining = quotas[++quotaIndex]?.count ?? 0;
        }
        if (ownerId === null) unassigned++;
        else assigned.set(ownerId, (assigned.get(ownerId) ?? 0) + 1);
        values.push({ ...row, services, ownerId, createdById: context.user.id, importBatchId: batch.id });
      }
      for (let i = 0; i < values.length; i += 40) {
        await tx.insert(clients).values(values.slice(i, i + 40));
      }
      return {
        batch, imported: values.length, duplicates: skipped, importedDuplicates: included.size, unassigned,
        ownerId: allocation.mode === "all" ? allocation.ownerId : null,
        assigned: ids.map((ownerId) => ({ ownerId, name: ownerNames.get(ownerId)!, count: assigned.get(ownerId) ?? 0 })),
      };
    });
  }),
};
