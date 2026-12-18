import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ScriptKind } from "../../api/shared/script-templates";
import { orpc } from "../lib/api";

export const useScriptTemplates = (kind: ScriptKind) => useQuery(orpc.scriptTemplates.list.queryOptions({ input: { kind } }));

export function useSaveScriptTemplate() {
  const qc = useQueryClient();
  return useMutation(orpc.scriptTemplates.save.mutationOptions({ onSuccess: () =>
    qc.invalidateQueries({ queryKey: orpc.scriptTemplates.list.key() }) }));
}
