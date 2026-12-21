import { inArray } from "drizzle-orm";
import type { db } from "../database";
import { clientPdfs, clientSimulations, clients, events, reports } from "../database/schema";
import { privatePdfStorage } from "./private-pdfs";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function deleteClientRecords(tx: Transaction, ids: number[]) {
  const uniqueIds = [...new Set(ids)];
  let deleted = 0;
  const simulationKeys: string[] = [];
  for (let i = 0; i < uniqueIds.length; i += 100) {
    const batch = uniqueIds.slice(i, i + 100);
    await tx.delete(reports).where(inArray(reports.clientId, batch));
    await tx.update(events).set({ clientId: null }).where(inArray(events.clientId, batch));
    // Remove attachment records even if SQLite foreign keys are disabled.
    await tx.delete(clientPdfs).where(inArray(clientPdfs.clientId, batch));
    const simulations = await tx.delete(clientSimulations).where(inArray(clientSimulations.clientId, batch)).returning({ key: clientSimulations.objectKey });
    for (const { key } of simulations) simulationKeys.push(key);
    const rows = await tx.delete(clients).where(inArray(clients.id, batch)).returning({ id: clients.id });
    deleted += rows.length;
  }
  return { deleted, simulationKeys };
}

/** Only remove storage objects after the transaction commits. */
export async function cleanDeletedSimulations(keys: string[]) {
  if (!keys.length) return;
  try {
    const store = privatePdfStorage();
    let failed = false;
    for (let i = 0; i < keys.length; i += 25) {
      const results = await Promise.allSettled(keys.slice(i, i + 25).map(key => store.remove(key)));
      failed ||= results.some(r => r.status === "rejected");
    }
    if (failed) console.warn("[client-simulations] Some private objects could not be removed");
  } catch { console.warn("[client-simulations] Private object cleanup failed"); }
}
