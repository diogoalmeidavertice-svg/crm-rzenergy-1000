import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export function useUserOptions() {
  return useQuery(orpc.users.options.queryOptions());
}
export function useUsers(enabled = true) {
  return useQuery(orpc.users.list.queryOptions({ enabled }));
}
function useInvalidateAll() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries();
}
export function useCreateUser() {
  const inv = useInvalidateAll();
  return useMutation(orpc.users.create.mutationOptions({ onSuccess: inv }));
}
export function useUpdateUserAccess() {
  const inv = useInvalidateAll();
  return useMutation(orpc.users.updateAccess.mutationOptions({ onSuccess: inv }));
}
export function useDeleteUser() {
  const inv = useInvalidateAll();
  return useMutation(orpc.users.delete.mutationOptions({ onSuccess: inv }));
}
export function useResetPassword() {
  return useMutation(orpc.users.resetPassword.mutationOptions());
}
export function useTransferClients() {
  const inv = useInvalidateAll();
  return useMutation(orpc.users.transferClients.mutationOptions({ onSuccess: inv }));
}
