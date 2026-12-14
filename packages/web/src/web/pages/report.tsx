import { useMemo, useState } from "react";
import { FileText, Send } from "lucide-react";
import { PageHeader } from "../components/layout";
import { Button } from "../components/ui/button";
import { Spinner, StatusBadge } from "../components/status";
import { useMe } from "../components/me";
import { useFeedback } from "../components/feedback";
import { useClientOptions } from "../queries/clients";
import { useCreateReport, useReports } from "../queries/reports";
import { errorMessage } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { STATUSES, type ClientStatus } from "../../api/shared/constants";

export default function ReportPage() {
  const me = useMe();
  const isAdmin = me.role === "admin";
  const { toast } = useFeedback();
  const clients = useClientOptions();
  const reports = useReports();
  const create = useCreateReport();
  const [clientId, setClientId] = useState<string>("");
  const [status, setStatus] = useState<ClientStatus | "">("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const clientList = useMemo(
    () => (clients.data ?? []).filter((c) => isAdmin ? true : c.ownerId === me.id),
    [clients.data, isAdmin, me.id],
  );

  const pickClient = (id: string) => {
    setClientId(id);
    const c = clientList.find((x) => String(x.id) === id);
    if (c) setStatus(c.status as ClientStatus);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!clientId) return setError("Escolha o cliente.");
    if (!status) return setError("Escolha o estado do cliente.");
    if (!text.trim()) return setError("Escreva o texto do report.");
    try {
      await create.mutateAsync({ clientId: Number(clientId), status, text });
      toast("Report guardado. O estado do cliente foi atualizado.");
      setText("");
      setClientId("");
      setStatus("");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const shown = (reports.data ?? []).filter((r) =>
    !filter ? true : `${r.clientName ?? ""} ${r.authorName} ${r.text}`.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <>
      <PageHeader
        title="Report"
        subtitle={me.role === "call_center"
          ? "Registe contactos e consulte o histórico dos clientes que lhe estão atribuídos. O estado escolhido atualiza o cliente."
          : "Registe o contacto feito, a proposta e os próximos passos. O estado escolhido atualiza o cliente."}
      />
      <div className="grid gap-6 lg:grid-cols-[400px_minmax(0,1fr)]">
        <form onSubmit={submit} className="card rise h-fit overflow-hidden" style={{ animationDelay: "60ms" }}>
          <div className="brand-line h-1" />
          <div className="space-y-4 p-5">
            <h2 className="flex items-center gap-2 font-bold">
              <FileText className="size-4 text-primary" /> Novo report
            </h2>
            <div>
              <label className="label" htmlFor="report-f1">Cliente *</label>
              <select aria-label="Cliente" id="report-f1" className="field" value={clientId} onChange={(e) => pickClient(e.target.value)} disabled={clients.isLoading}>
                <option value="">{clients.isLoading ? "A carregar…" : "Escolher cliente…"}</option>
                {clientList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {!clients.isLoading && clientList.length === 0 && (
                <p className="mt-1.5 text-xs text-muted-foreground">Ainda não tem clientes atribuídos.</p>
              )}
            </div>
            <div>
              <label className="label" htmlFor="report-f2">Estado do cliente *</label>
              <div className="grid grid-cols-2 gap-2">
                {STATUSES.map((s) => (
                  <button
                    type="button"
                    key={s}
                    onClick={() => setStatus(s)}
                    className={`flex h-10 items-center justify-center rounded-lg border text-xs font-semibold transition ${status === s ? "border-primary bg-primary/10 ring-2 ring-primary/20" : "border-input hover:bg-muted"}`}
                    aria-pressed={status === s}
                  >
                    <StatusBadge status={s} className="bg-transparent ring-0" />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="label">Report *</p>
              <textarea aria-label="Estado do cliente" id="report-f2"
                className="field"
                rows={6}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Contacto feito, proposta apresentada, próximos passos…"
              />
            </div>
            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
            <Button type="submit" className="h-10 w-full" disabled={create.isPending}>
              {create.isPending ? <Spinner /> : <Send />} Submeter report
            </Button>
          </div>
        </form>

        <section className="card rise overflow-hidden" style={{ animationDelay: "120ms" }}>
          <div className="flex flex-col gap-3 border-b border-border px-5 py-3 sm:flex-row sm:items-center">
            <h2 className="mr-auto font-bold">Histórico de reports</h2>
            <input aria-label="Filtrar histórico…"
              className="field h-9 sm:w-60"
              placeholder="Filtrar histórico…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          {reports.isLoading ? (
            <div className="grid h-60 place-items-center text-primary">
              <Spinner className="size-6" />
            </div>
          ) : shown.length === 0 ? (
            <p className="py-16 text-center text-sm text-muted-foreground">
              {filter ? "Nenhum report corresponde ao filtro." : "Ainda não existem reports."}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {shown.map((r) => (
                <li key={r.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span className="font-semibold">{r.clientName ?? "Cliente removido"}</span>
                    <StatusBadge status={r.status} />
                    <span className="ml-auto text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground/80">{r.authorName}</span> · {formatDateTime(r.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{r.text}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
