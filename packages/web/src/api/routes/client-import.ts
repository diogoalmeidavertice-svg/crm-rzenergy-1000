import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import { clients, users } from "../database/schema";
import { adminOnly } from "../middleware/auth";
import { IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, importRow, type ImportRow } from "../shared/client-import";

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
const identifier = (value: string) => normalize(value).replace(/[\s.()-]+/g, "");
function keysFor(row: Pick<ImportRow, "name" | "nif" | "email" | "phone" | "address" | "cpe" | "cui">) {
  const cpe = identifier(row.cpe);
  const cui = identifier(row.cui);
  if (cpe || cui) return [cpe && `cpe:${cpe}`, cui && `cui:${cui}`].filter(Boolean);
  return [JSON.stringify([normalize(row.name), identifier(row.nif), normalize(row.email), identifier(row.phone), normalize(row.address)])];
}

export const clientImport = {
  import: adminOnly.input(z.object({
    rows: z.array(importRow).min(1).max(IMPORT_MAX_ROWS),
    ownerId: z.number().int().positive().nullable(),
  })).handler(async ({ input, context }) => {
    if (new TextEncoder().encode(JSON.stringify(input)).byteLength > IMPORT_MAX_BYTES)
      throw new ORPCError("BAD_REQUEST", { message: "Os dados excedem 2 MB. Divida o Excel por ficheiros menores." });

    // Keep duplicate checking and writes in one transaction, including concurrent imports.
    return db.transaction(async (tx) => {
      if (input.ownerId !== null) {
        const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.id, input.ownerId));
        if (!owner) throw new ORPCError("BAD_REQUEST", { message: "O responsável selecionado já não está disponível." });
      }
      const existing = await tx.select({
        name: clients.name, nif: clients.nif, phone: clients.phone, email: clients.email,
        address: clients.address, cpe: clients.cpe, cui: clients.cui,
      }).from(clients);
      const seen = new Set(existing.flatMap(keysFor));
      const values: (typeof clients.$inferInsert)[] = [];
      const duplicates: number[] = [];
      for (const { line, ...row } of input.rows) {
        const keys = keysFor(row);
        if (keys.some((key) => seen.has(key))) {
          duplicates.push(line);
          continue;
        }
        keys.forEach((key) => seen.add(key));
        const services = [row.cpe && "eletricidade", row.cui && "gas"].filter(Boolean).join(",");
        values.push({ ...row, services, ownerId: input.ownerId, createdById: context.user.id });
      }
      for (let i = 0; i < values.length; i += 40) {
        await tx.insert(clients).values(values.slice(i, i + 40));
      }
      return { imported: values.length, duplicates, ownerId: input.ownerId };
    });
  }),
};
