import { useEffect, useId, useRef, useState } from "react";
import { Download, FileText, Trash2 } from "lucide-react";
import { useFeedback } from "./feedback";
import { Button } from "./ui/button";
import { Spinner } from "./status";
import { errorMessage } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { downloadClientSimulation, useProposalClients, useProposalHistory, useRemoveSimulationProposal, type SimulatorType } from "../queries/client-simulations";

function Pages({ page, hasMore, onPage }: { page: number; hasMore?: boolean; onPage: (page: number) => void }) {
  if (page === 1 && !hasMore) return null;
  return <div className="mt-3 flex items-center justify-end gap-2">
    <Button type="button" size="sm" variant="outline" disabled={page === 1} onClick={() => onPage(page - 1)}>Anterior</Button>
    <span className="text-xs text-muted-foreground">Página {page}</span>
    <Button type="button" size="sm" variant="outline" disabled={!hasMore} onClick={() => onPage(page + 1)}>Seguinte</Button>
  </div>;
}

export function ProposalDestination({ filename, action, onSave, onCancel }: {
  filename: string; action: "save" | "download"; onSave: (clientId: number | null) => Promise<void>; onCancel: () => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<{ id: number; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const query = useProposalClients(search.trim(), page);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const save = async (id: number | null) => {
    setBusy(true); setError("");
    try { await onSave(id); }
    catch (err) { setError(errorMessage(err)); setBusy(false); }
  };
  return <dialog ref={dialog} onClose={onCancel} onCancel={e => { if (busy) e.preventDefault(); }} aria-labelledby={title} className="m-auto max-h-[90dvh] w-[min(560px,calc(100%-1.5rem))] max-w-none overflow-y-auto rounded-xl border border-border bg-card p-5 text-foreground backdrop:bg-black/55">
    <h2 id={title} className="text-lg font-bold">{action === "download" ? "Guardar e descarregar PDF" : "Guardar proposta"}</h2>
    <p className="mt-1 break-all text-sm text-muted-foreground">{filename}</p>
    <p className="mt-3 text-sm">Escolha um cliente para guardar o PDF na ficha e em Propostas. Se não existir ficha, guarde só em Propostas.</p>
    <label className="mt-4 block text-sm font-semibold">Pesquisar cliente
      <input aria-label="Pesquisar cliente" value={search} maxLength={100} disabled={busy} placeholder="Nome ou NIF" onChange={e => { setSearch(e.target.value); setPage(1); }} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal" />
    </label>
    <fieldset aria-label="Clientes disponíveis" disabled={busy} className="mt-2 max-h-48 min-w-0 overflow-y-auto rounded-lg border border-border text-sm">
      {query.isPending ? <p className="p-3 text-muted-foreground">A procurar clientes…</p> : query.isError ? <p role="alert" className="p-3">Não foi possível consultar os clientes. <button type="button" className="underline" onClick={() => void query.refetch()}>Tentar novamente</button></p> : !query.data.items.length ? <p className="p-3 text-muted-foreground">Nenhum cliente encontrado.</p> : query.data.items.map(item => <label key={item.id} className="flex cursor-pointer items-start gap-2 border-b border-border px-3 py-2 last:border-0 hover:bg-muted">
        <input type="radio" aria-labelledby={`${title}-${item.id}`} name={title} className="mt-0.5 accent-primary" checked={selected?.id === item.id} onChange={() => setSelected(item)} />
        <span id={`${title}-${item.id}`} className="break-words">{item.name}{item.nif && <span className="ml-2 text-xs text-muted-foreground">NIF {item.nif}</span>}</span>
      </label>)}
    </fieldset>
    <fieldset disabled={busy}><Pages page={page} hasMore={query.data?.hasMore} onPage={setPage} /></fieldset>
    {selected && <p className="mt-2 break-words text-sm text-muted-foreground">Cliente selecionado: <strong className="text-foreground">{selected.name}</strong></p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">O PDF não foi guardado. {error}</p>}
    <div className="mt-4 flex flex-wrap justify-end gap-2">
      <Button type="button" variant="ghost" disabled={busy} onClick={() => dialog.current?.close()}>Cancelar</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={() => void save(null)}>Guardar só em Propostas</Button>
      <Button type="button" disabled={!selected || busy} onClick={() => { if (selected) void save(selected.id); }}>Guardar com cliente</Button>
    </div>
    {busy && <output className="mt-2 block text-right text-sm text-muted-foreground">A guardar proposta…</output>}
  </dialog>;
}

function ProposalGroup({ simulator, title }: { simulator: SimulatorType; title: string }) {
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const query = useProposalHistory(simulator, page);
  const { confirm, toast } = useFeedback();
  const removal = useRemoveSimulationProposal();
  const remove = async (pdf: { id: string; clientId: number | null; name: string }) => {
    const accepted = await confirm({
      title: "Eliminar proposta?",
      message: <><strong className="break-all text-foreground">{pdf.name}</strong><p className="mt-1">{pdf.clientId === null
        ? "O PDF será eliminado de Propostas."
        : "O PDF será eliminado de Propostas e da ficha do cliente."} Esta ação não pode ser anulada.</p></>,
      confirmLabel: "Eliminar proposta",
      danger: true,
    });
    if (!accepted) return;
    setError("");
    try {
      await removal.mutateAsync({ id: pdf.id, clientId: pdf.clientId });
      toast("Proposta eliminada.");
    } catch (err) { setError(errorMessage(err)); }
  };
  const download = async (clientId: number | null, id: string) => {
    setBusy(id); setError("");
    try {
      const { url } = await downloadClientSimulation(clientId, id);
      const link = document.createElement("a");
      link.href = url;
      link.rel = "noreferrer";
      link.click();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(null); }
  };
  return <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
    <h2 className="flex items-center gap-2 font-bold"><FileText className="size-4 text-primary" />{title}</h2>
    {query.isPending ? <p className="mt-3 text-sm text-muted-foreground">A carregar propostas…</p> : query.isError ?
      <p role="alert" className="mt-3 text-sm">Não foi possível carregar as propostas. <button type="button" className="font-semibold text-primary underline" onClick={() => void query.refetch()}>Tentar novamente</button></p> : !query.data.items.length ?
      <p className="mt-3 text-sm text-muted-foreground">{page === 1 ? "Ainda não há propostas guardadas." : "Não há propostas nesta página."}</p> :
      <ul className="mt-2 divide-y divide-border">{query.data.items.map(pdf => <li key={pdf.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
        <div className="min-w-0"><p className="break-all font-semibold">{pdf.name}</p><p className="break-words text-xs text-muted-foreground">{pdf.clientName ?? "Sem cliente"} · {formatDateTime(pdf.createdAt)}</p></div>
        <div className="flex shrink-0 items-center gap-1">
          <Button type="button" variant="ghost" size="icon" disabled={busy !== null || removal.isPending} aria-label={`Descarregar ${pdf.name}`} onClick={() => void download(pdf.clientId, pdf.id)}>{busy === pdf.id ? <Spinner /> : <Download className="size-4" />}</Button>
          <Button type="button" variant="ghost" size="icon" className="text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={busy !== null || removal.isPending} aria-label={`Eliminar ${pdf.name}`} title="Eliminar proposta" onClick={() => void remove(pdf)}>{removal.isPending && removal.variables?.id === pdf.id ? <Spinner /> : <Trash2 className="size-4" />}</Button>
        </div>
      </li>)}</ul>}
    {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
    <Pages page={page} hasMore={query.data?.hasMore} onPage={setPage} />
  </section>;
}

export function SimulatorProposals() {
  return <div className="grid items-start gap-4 lg:grid-cols-2">
    <ProposalGroup simulator="res-neg" title="Propostas RES/NEG" />
    <ProposalGroup simulator="medem" title="Propostas Medem" />
  </div>;
}
