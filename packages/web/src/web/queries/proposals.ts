import { useMutation, useQuery } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export function useProposalAvailability() {
  return useQuery(orpc.proposals.availability.queryOptions({ refetchInterval: false }));
}

export function useRequestProposal() {
  return useMutation(orpc.proposals.create.mutationOptions({ retry: false }));
}
