import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export const useChatOverview = () => useQuery(orpc.chat.overview.queryOptions({ refetchInterval: 10_000 }));

export const useChatMessages = (peerId: number | null) => useQuery(orpc.chat.messages.queryOptions({ input: { peerId } }));

export function useChatHistory() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (input: { peerId: number | null; before: number }) =>
    qc.fetchQuery(orpc.chat.messages.queryOptions({ input })) });
}

export function useSendChatMessage() {
  const qc = useQueryClient();
  return useMutation(orpc.chat.send.mutationOptions({ onSuccess: () =>
    qc.invalidateQueries({ queryKey: orpc.chat.messages.key() }) }));
}

export function useMarkChatRead() {
  const qc = useQueryClient();
  return useMutation(orpc.chat.markRead.mutationOptions({ onSuccess: () =>
    qc.invalidateQueries({ queryKey: orpc.chat.overview.key() }) }));
}
