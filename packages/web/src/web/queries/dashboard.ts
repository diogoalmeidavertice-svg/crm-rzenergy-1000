import { useQuery } from "@tanstack/react-query";
import { orpc } from "../lib/api";
import type { ClientStatus } from "../../api/shared/constants";

export function useDashboard(owner?: number | "unassigned", status?: ClientStatus) {
  return useQuery(orpc.dashboard.overview.queryOptions({ input: { owner, status } }));
}