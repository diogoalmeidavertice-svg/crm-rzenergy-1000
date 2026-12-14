import { useQuery } from "@tanstack/react-query";
import { client, orpc } from "../lib/api";

export const clientPdfsQuery = (clientId: number) => orpc.clientAttachments.list.queryOptions({ input: { clientId } });
export const useClientPdfs = (clientId: number) => useQuery(clientPdfsQuery(clientId));

export async function uploadClientPdf(clientId: number, file: File) {
  const { id, url } = await client.clientAttachments.prepare({ clientId, name: file.name, size: file.size });
  const result = await fetch(url, { method: "PUT", body: file, headers: { "Content-Type": "application/pdf" }, credentials: "omit" });
  if (!result.ok) throw new Error("Não foi possível carregar o PDF. Tente novamente.");
  await client.clientAttachments.finish({ clientId, id });
}
