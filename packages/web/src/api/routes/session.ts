import { count } from "drizzle-orm";
import { base } from "../__core/app";
import { db } from "../database";
import { users } from "../database/schema";
import { userFromHeaders } from "../lib/session";

export const session = {
  status: base.handler(async ({ context }) => {
    const n = (await db.select({ n: count() }).from(users))[0]?.n ?? 0;
    const user = n > 0 ? await userFromHeaders(context.headers) : null;
    return { needsSetup: n === 0, user };
  }),
};
