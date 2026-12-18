import { inArray } from "drizzle-orm";
import type { db } from "../database";
import { clientPdfs, clients, events, reports } from "../database/schema";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function deleteClientRecords(tx: Transaction, ids: number[]) {
  const uniqueIds = [...new Set(ids)];
  let deleted = 0;
  for (let i = 0; i < uniqueIds.length; i += 100) {
    const batch = uniqueIds.slice(i, i + 100);
    await tx.delete(reports).where(inArray(reports.clientId, batch));
    await tx.update(events).set({ clientId: null }).where(inArray(events.clientId, batch));
    // Remove attachment records even if SQLite foreign keys are disabled.
    await tx.delete(clientPdfs).where(inArray(clientPdfs.clientId, batch));
    const rows = await tx.delete(clients).where(inArray(clients.id, batch)).returning({ id: clients.id });
    deleted += rows.length;
  }
  return deleted;
}