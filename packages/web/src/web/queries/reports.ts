import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export function useReports() {
  return useQuery(orpc.reports.list.queryOptions({ input: { limit: 200 } }));
}
export function useCreateReport() {
  const qc = useQueryClient();
  return useMutation(
    orpc.reports.create.mutationOptions({
      onSuccess: (_report, input) =>
        Promise.all([
          qc.invalidateQueries({ queryKey: orpc.reports.key() }),
          qc.invalidateQueries({ queryKey: orpc.clients.key() }),
          ...(input.appointment ? [qc.invalidateQueries({ queryKey: orpc.events.key() })] : []),
        ]),
    }),
  );
}
