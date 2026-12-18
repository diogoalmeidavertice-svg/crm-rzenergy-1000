import { ORPCError } from "@orpc/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import { scriptTemplates as templates } from "../database/schema";
import { adminOnly, authed } from "../middleware/auth";
import { SCRIPT_BODY_LIMIT, SCRIPT_HEADING_LIMIT, SCRIPT_KINDS } from "../shared/script-templates";

const category = z.object({ kind: z.enum(SCRIPT_KINDS) });
const singleLine = z.string().trim().min(1).max(SCRIPT_HEADING_LIMIT).regex(/^[^\r\n\u2028\u2029]+$/u);
const editor = category.extend({
  id: z.uuid().optional(),
  heading: singleLine,
  emailTitle: singleLine.optional(),
  body: z.string().max(SCRIPT_BODY_LIMIT).refine((body) => body.trim().length > 0),
}).refine(({ kind, emailTitle }) => kind !== "email" || emailTitle !== undefined, {
  path: ["emailTitle"], message: "Indique um título para o modelo de email.",
});

export const scriptTemplates = {
  list: authed.input(category).handler(({ input }) =>
    db.select({ id: templates.id, heading: templates.heading, emailTitle: templates.emailTitle, body: templates.body })
      .from(templates).where(eq(templates.kind, input.kind)).orderBy(desc(templates.updatedAt), desc(templates.id)),
  ),
  save: adminOnly.input(editor).handler(async ({ input }) => {
    const values = { heading: input.heading, emailTitle: input.kind === "email" ? input.emailTitle : null, body: input.body, updatedAt: new Date() };
    if (input.id) {
      const [updated] = await db.update(templates).set(values)
        .where(and(eq(templates.id, input.id), eq(templates.kind, input.kind))).returning({ id: templates.id });
      if (!updated) throw new ORPCError("NOT_FOUND", { message: "Texto não encontrado nesta sub-aba." });
      return updated;
    }
    const id = crypto.randomUUID();
    await db.insert(templates).values({ id, kind: input.kind, ...values });
    return { id };
  }),
};
