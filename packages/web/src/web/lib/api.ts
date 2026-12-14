import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import type { AppRouterClient } from "../../api";
import { getFallbackToken } from "./token";

const link = new RPCLink({
  url: `${window.location.origin}/api/rpc`,
  fetch: (request, init) => fetch(request, { ...init, credentials: "include" }),
  headers: () => {
    const token = getFallbackToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  },
});

/** Direct typed client: await client.ping() */
export const client: AppRouterClient = createORPCClient(link);

/** TanStack Query helpers: useQuery(orpc.ping.queryOptions()) */
export const orpc = createTanstackQueryUtils(client);

/** Extrai uma mensagem de erro legível (pt-PT). */
export function errorMessage(e: unknown): string {
  const err = e as { message?: string; data?: { issues?: { message?: string }[] }; code?: string };
  const issue = err?.data?.issues?.[0]?.message;
  if (issue) return issue;
  if (err?.message && !/^(Input validation failed|Failed to fetch)$/i.test(err.message))
    return err.message;
  if (err?.message === "Failed to fetch") return "Sem ligação ao servidor. Tente novamente.";
  return "Ocorreu um erro. Tente novamente.";
}
