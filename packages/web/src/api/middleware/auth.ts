import { ORPCError } from "@orpc/server";
import { base } from "../__core/app";
import { userFromHeaders } from "../lib/session";

/** Procedimentos protegidos — `context.user` nunca é null. */
export const authed = base.use(async ({ context, next }) => {
  const user = await userFromHeaders(context.headers);
  if (!user) throw new ORPCError("UNAUTHORIZED", { message: "Sessão expirada. Entre novamente." });
  return next({ context: { user } });
});

/** Operações indisponíveis ao Call Center. */
export const withoutCallCenter = authed.use(async ({ context, next }) => {
  if (context.user.role === "call_center")
    throw new ORPCError("FORBIDDEN", { message: "Sem permissão para esta ação." });
  return next();
});

/** Apenas Admin. */
export const adminOnly = authed.use(async ({ context, next }) => {
  if (context.user.role !== "admin")
    throw new ORPCError("FORBIDDEN", { message: "Sem permissão para esta ação." });
  return next();
});
