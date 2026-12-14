import { ORPCError } from "@orpc/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import * as T from "../database/schema";
import { contactAppointment, contactEventValues } from "../lib/contact-appointment";
import { authed } from "../middleware/auth";
import { STATUSES } from "../shared/constants";
import { clientOwnerScope, getAccessibleClient } from "./clients";

export const reports = {
  list: authed
    .input(z.object({ limit: z.number().int().min(1).max(500).default(100) }))
    .handler(async ({ input, context }) => {
      const cols = {
        id: T.reports.id,
        clientId: T.reports.clientId,
        clientName: T.clients.name,
        authorId: T.reports.authorId,
        authorName: T.reports.authorName,
        status: T.reports.status,
        text: T.reports.text,
        createdAt: T.reports.createdAt,
      };
      const base = db.select(cols).from(T.reports).leftJoin(T.clients, eq(T.clients.id, T.reports.clientId));
      const scope = context.user.role === "call_center"
        ? clientOwnerScope(context.user)
        : context.user.role === "comercial" ? eq(T.reports.authorId, context.user.id) : undefined;
      const scoped = base.where(scope);
      return scoped.orderBy(desc(T.reports.createdAt), desc(T.reports.id)).limit(input.limit);
    }),

  create: authed
    .input(
      z.object({
        clientId: z.number({ error: "Escolha o cliente." }).int(),
        status: z.enum(STATUSES, { error: "Estado inválido." }),
        text: z.string().trim().min(1, "Escreva o texto do report.").max(10000),
        appointment: contactAppointment.optional(),
      }),
    )
    .handler(async ({ input, context }) => {
      const c = await getAccessibleClient(context.user, input.clientId, { ownedOnly: true });
      return db.transaction(async (tx) => {
        const [updated] = await tx
          .update(T.clients)
          .set({ status: input.status, updatedAt: new Date() })
          .where(and(eq(T.clients.id, c.id), clientOwnerScope(context.user)))
          .returning({ id: T.clients.id, ownerId: T.clients.ownerId });
        if (!updated) throw new ORPCError("FORBIDDEN", { message: "Sem acesso a este cliente." });
        if (input.appointment) {
          await tx.insert(T.events).values(contactEventValues(updated, input.appointment));
        }
        const [r] = await tx
          .insert(T.reports)
          .values({
            clientId: c.id,
            authorId: context.user.id,
            authorName: context.user.name,
            status: input.status,
            text: input.text,
          })
          .returning({ id: T.reports.id });
        return r!;
      });
    }),
};
