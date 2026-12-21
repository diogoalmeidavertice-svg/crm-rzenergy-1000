import { useState } from "react";
import { Download, FileText } from "lucide-react";
import { downloadClientSimulation, useClientSimulations } from "../queries/client-simulations";
import { errorMessage } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { Button } from "./ui/button";
import { Spinner } from "./status";

export function ClientSimulationPdfs({ clientId }: { clientId: number }) {
  const query = useClientSimulations(clientId);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const download = async (id: string) => {
    setError("");
    setBusy(id);
    try {
      const { url } = await downloadClientSimulation(clientId, id);
      const link = document.createElement("a");
      link.href = url;
      link.rel = "noreferrer";
      link.click();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(null); }
  };
  return <div className="mt-4 text-sm">
    <h3 className="flex items-center gap-2 font-bold"><FileText className="size-4 text-primary" /> Propostas de simulação</h3>
    {query.isPending ? <p className="mt-2 text-muted-foreground">A carregar propostas…</p> : query.isError ?
      <p role="alert" className="mt-2 text-red-700 dark:text-red-300">Não foi possível carregar as propostas.</p> : !query.data.length ?
      <p className="mt-2 text-muted-foreground">Ainda não existem propostas de simulação guardadas.</p> :
      <ul className="mt-2 max-h-64 divide-y divide-border overflow-y-auto">{query.data.map(pdf => <li key={pdf.id} className="flex items-center justify-between gap-3 py-2">
        <div className="min-w-0"><p className="break-all font-medium">{pdf.name}</p><p className="text-xs text-muted-foreground">{pdf.simulator === "medem" ? "Medem" : "RES/NEG"} · {formatDateTime(pdf.createdAt)}</p></div>
        <Button type="button" variant="ghost" size="sm" disabled={busy !== null} aria-label={`Descarregar ${pdf.name}`} onClick={() => void download(pdf.id)}>
          {busy === pdf.id ? <Spinner /> : <Download className="size-4" />}
        </Button>
      </li>)}</ul>}
    {error && <p role="alert" className="mt-2 text-red-700 dark:text-red-300">{error}</p>}
  </div>;
}
