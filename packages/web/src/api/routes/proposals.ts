import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getProposalCrmConfig, submitProposal } from "../lib/proposal-crm";
import { db } from "../database";
import { clientPdfs, clients } from "../database/schema";
import { authed } from "../middleware/auth";

export const proposals = {
  availability: authed.handler(() => ({ configured: Boolean(getProposalCrmConfig()) })),
  create: authed
    .input(z.object({ clientId: z.number().int().positive(), attemptId: z.uuid() }))
    .handler(async ({ input, context }) => {
      const fetchSite = context.headers.get("sec-fetch-site");
      if (fetchSite && fetchSite !== "same-origin")
        throw new ORPCError("FORBIDDEN", { message: "Pedido de origem não autorizada." });
      // A atribuição é obrigatória para todos os perfis, incluindo Administrador.
      const [client] = await db.select().from(clients).where(and(
        eq(clients.id, input.clientId),
        eq(clients.ownerId, context.user.id),
      ));
      if (!client)
        throw new ORPCError("FORBIDDEN", { message: "Só pode pedir propostas para clientes que lhe estão atribuídos." });
      const config = getProposalCrmConfig();
      if (!config)
        throw new ORPCError("SERVICE_UNAVAILABLE", {
          message: "A ligação ao CRM de propostas ainda não está configurada.",
        });
      const files = await db.select({ name: clientPdfs.name, size: clientPdfs.size, key: clientPdfs.objectKey })
        .from(clientPdfs).innerJoin(clients, eq(clients.id, clientPdfs.clientId))
        .where(and(eq(clientPdfs.clientId, input.clientId), eq(clients.ownerId, context.user.id))).orderBy(clientPdfs.slot);
      if (files.some(file => !file.key))
        throw new ORPCError("BAD_REQUEST", { message: "Há PDFs com carregamento incompleto. Remova-os ou volte a anexá-los antes de enviar o pedido." });
      return submitProposal(config, client, input.attemptId, files.flatMap(({ key, ...file }) => key ? [{ ...file, key }] : []));
    }),
};
