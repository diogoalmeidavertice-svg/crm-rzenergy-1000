import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { client, orpc } from "../lib/api";

export type SimulatorType = "res-neg" | "medem";
export const useClientSimulations = (clientId: number) => useQuery(orpc.clientSimulations.list.queryOptions({ input: { clientId } }));
export const useProposalHistory = (simulator: SimulatorType, page: number) => useQuery(orpc.clientSimulations.history.queryOptions({ input: { simulator, page } }));
export const useProposalClients = (search: string, page: number) => useQuery(orpc.clientSimulations.clientOptions.queryOptions({ input: { search, page } }));
export function useSaveClientSimulation() {
  const cache = useQueryClient();
  return useCallback(async (clientId: number | null, simulator: SimulatorType, pdf: File) => {
    await client.clientSimulations.save({ clientId, simulator, pdf });
    void cache.invalidateQueries({ queryKey: orpc.clientSimulations.key() });
  }, [cache]);
}
export const downloadClientSimulation = (clientId: number | null, id: string) => client.clientSimulations.download({ clientId, id });

export function useRemoveSimulationProposal() {
  const cache = useQueryClient();
  return useMutation(orpc.clientSimulations.remove.mutationOptions({ onSuccess: () =>
    cache.invalidateQueries({ queryKey: orpc.clientSimulations.key() }),
  }));
}
