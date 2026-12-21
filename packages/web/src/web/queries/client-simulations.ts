import { useQuery } from "@tanstack/react-query";
import { client, orpc } from "../lib/api";

export const useClientSimulations = (clientId: number) => useQuery(orpc.clientSimulations.list.queryOptions({ input: { clientId } }));
export const saveClientSimulation = (clientId: number, simulator: "res-neg" | "medem", pdf: File) => client.clientSimulations.save({ clientId, simulator, pdf });
export const downloadClientSimulation = (clientId: number, id: string) => client.clientSimulations.download({ clientId, id });
