import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export function useEvents(from: string, to: string, ownerId: number | null) {
  return useQuery(
    orpc.events.list.queryOptions({
      input: { from, to, ownerId },
      placeholderData: keepPreviousData,
    }),
  );
}
export function useUpcoming(today: string, ownerId: number | null) {
  return useQuery(orpc.events.upcoming.queryOptions({ input: { today, ownerId } }));
}
function useInv() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: orpc.events.key() });
}
export function useCreateEvent() {
  const inv = useInv();
  return useMutation(orpc.events.create.mutationOptions({ onSuccess: inv }));
}
export function useScheduleContact() {
  const inv = useInv();
  return useMutation(orpc.events.scheduleContact.mutationOptions({ onSuccess: inv }));
}
export function useUpdateEvent() {
  const inv = useInv();
  return useMutation(orpc.events.update.mutationOptions({ onSuccess: inv }));
}
export function useDeleteEvent() {
  const inv = useInv();
  return useMutation(orpc.events.delete.mutationOptions({ onSuccess: inv }));
}
