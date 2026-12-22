import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";
import type { ClientStatus, Service } from "../../api/shared/constants";

export type ClientFilters = {
  search: string;
  status: ClientStatus | null;
  service: Service | null;
  page: number;
  unassigned?: boolean;
  ownerId?: number;
  importBatchId?: string;
};

export function useClients(f: ClientFilters) {
  return useQuery(
    orpc.clients.list.queryOptions({ input: f, placeholderData: keepPreviousData }),
  );
}
export function useClientBatchOptions() {
  return useQuery(orpc.clients.batchOptions.queryOptions());
}
export function useClientOptions() {
  return useQuery(orpc.clients.options.queryOptions());
}
export function useClient(id: number | null) {
  return useQuery(
    orpc.clients.get.queryOptions({ input: { id: id ?? 0 }, enabled: !!id && id > 0 }),
  );
}
function useInv() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: orpc.clients.key() }),
      qc.invalidateQueries({ queryKey: orpc.events.key() }),
      qc.invalidateQueries({ queryKey: orpc.reports.key() }),
      qc.invalidateQueries({ queryKey: orpc.users.key() }),
    ]);
}
export function useImportClients() {
  const inv = useInv();
  const qc = useQueryClient();
  return useMutation(orpc.clientImport.import.mutationOptions({ onSuccess: () => Promise.all([
    inv(), qc.invalidateQueries({ queryKey: orpc.dashboard.key() }),
    qc.invalidateQueries({ queryKey: orpc.clientImport.listBatches.key() }),
  ]) }));
}
export function useClientImportBatches(enabled = true) {
  return useQuery(orpc.clientImport.listBatches.queryOptions({ enabled }));
}
export function useDeleteClientImportBatch() {
  const inv = useInv();
  const qc = useQueryClient();
  return useMutation(orpc.clientImport.deleteBatch.mutationOptions({ onSuccess: () => Promise.all([
    inv(), qc.invalidateQueries({ queryKey: orpc.dashboard.key() }),
    qc.invalidateQueries({ queryKey: orpc.clientImport.listBatches.key() }),
  ]) }));
}
export function useCheckClientImport() {
  return useMutation(orpc.clientImport.check.mutationOptions());
}
export function useCreateClient() {
  const inv = useInv();
  return useMutation(orpc.clients.create.mutationOptions({ onSuccess: inv }));
}
export function useUpdateClient() {
  const inv = useInv();
  return useMutation(orpc.clients.update.mutationOptions({ onSuccess: inv }));
}
export function useDeleteClient() {
  const inv = useInv();
  return useMutation(orpc.clients.delete.mutationOptions({ onSuccess: inv }));
}
export function useDeleteSelectedClients() {
  const inv = useInv();
  return useMutation(orpc.clients.deleteSelected.mutationOptions({ onSuccess: inv }));
}
export function useAssignClients() {
  const inv = useInv();
  return useMutation(orpc.clients.assign.mutationOptions({ onSuccess: inv }));
}
