import { useQuery } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export function useSession() {
  return useQuery(orpc.session.status.queryOptions({ refetchInterval: 30_000, retry: 1 }));
}
