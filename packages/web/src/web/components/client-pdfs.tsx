import { useState } from "react";
import { Download, FileUp, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { client, errorMessage } from "../lib/api";
import { useClientPdfs, clientPdfsQuery, uploadClientPdf } from "../queries/client-pdfs";
import { Button } from "./ui/button";

export function ClientPdfs({ clientId, locked, onBusy }: { clientId: number; locked: boolean; onBusy: (busy: boolean) => void }) {
  const query = useClientPdfs(clientId);
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const rows = query.data ?? [];
  const synchronize = async (action: () => Promise<void>) => {
    setBusy(true);
    onBusy(true);
    setProblem("");
    try { await action(); }
    catch (error) { setProblem(errorMessage(error)); }
    finally {
      await cache.invalidateQueries({ queryKey: clientPdfsQuery(clientId).queryKey });
      setBusy(false);
      onBusy(false);
    }
  };
  const upload = async (files: File[]) => {
    if (files.length + rows.length > 3) { setProblem("Pode anexar até 3 PDFs por ficha."); return; }
    if (files.some(file => !/\.pdf$/i.test(file.name) || file.size > 2 * 1024 * 1024 || file.size < 5)) {
      setProblem("Selecione ficheiros PDF válidos, até 2 MiB por ficheiro."); return;
    }
    await synchronize(async () => { for (const file of files) await uploadClientPdf(clientId, file); });
  };
  const download = async (id: string) => {
    const { url } = await client.clientAttachments.download({ clientId, id });
    const link = document.createElement("a");
    link.href = url;
    link.rel = "noreferrer";
    link.click();
  };
  return (
    <section aria-label="Anexos PDF" className="mt-5 rounded-lg border border-border p-3.5 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="font-semibold">Anexos PDF</h3><p className="text-muted-foreground">Até 3 PDFs de 2 MiB por ficheiro. Seguem com o pedido de proposta.</p></div>
        <label className="inline-flex items-center gap-2 font-semibold">
          <FileUp className="size-4 shrink-0" />
          <span className="sr-only">Anexar PDFs</span>
          <input type="file" aria-label="Anexar PDFs" accept="application/pdf,.pdf" multiple className="max-w-52 text-xs" disabled={locked || busy || !query.isSuccess || rows.length >= 3}
            onChange={event => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; if (files.length) void upload(files); }} />
        </label>
      </div>
      {query.isPending && <p className="mt-2 text-muted-foreground">A carregar anexos…</p>}
      {query.isError && <p role="alert" className="mt-2 text-red-700 dark:text-red-300">Não foi possível carregar os anexos.</p>}
      {problem && <p role="alert" className="mt-2 text-red-700 dark:text-red-300">{problem}</p>}
      {busy && <output className="mt-2 block text-muted-foreground">A processar anexos…</output>}
      {!!rows.length && <ul className="mt-2 divide-y divide-border">{rows.map(row => <li key={row.id} className="flex items-center justify-between gap-2 py-1">
        <span className="min-w-0 break-all">{row.name}{!row.ready && <span className="ml-2 text-muted-foreground">Carregamento incompleto — remova e volte a anexar.</span>}</span>
        <span className="flex shrink-0 items-center gap-1">
          {row.ready && <Button type="button" size="sm" variant="ghost" disabled={locked || busy} aria-label={`Descarregar ${row.name}`} onClick={() => void synchronize(() => download(row.id))}><Download className="size-4" /></Button>}
          <Button type="button" size="sm" variant="ghost" disabled={locked || busy} aria-label={`Remover ${row.name}`} onClick={() => void synchronize(() => client.clientAttachments.remove({ clientId, id: row.id }))}><Trash2 className="size-4" /></Button>
        </span>
      </li>)}</ul>}
    </section>
  );
}
