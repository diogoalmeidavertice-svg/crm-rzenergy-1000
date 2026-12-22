import { useEffect, useState } from "react";
import { Calculator, History } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "./ui/modal";
import { Button } from "./ui/button";
import { Spinner, StatusBadge } from "./status";
import { useMe } from "./me";
import { ClientSimulationPdfs } from "./client-simulation-pdfs";
import { ProposalAction } from "./proposal-action";
import { ClientReportAction } from "./client-report-action";
import { ClientScheduleAction } from "./client-schedule-action";
import { useFeedback } from "./feedback";
import { useClient, useCreateClient, useUpdateClient } from "../queries/clients";
import { useCreateReport } from "../queries/reports";
import { useUserOptions } from "../queries/users";
import { errorMessage } from "../lib/api";
import { formatDateTime } from "../lib/format";
import {
  SERVICES,
  SERVICE_LABEL,
  STATUSES,
  STATUS_LABEL,
  type ClientStatus,
  type Service,
} from "../../api/shared/constants";

type Form = {
  name: string;
  nif: string;
  phone: string;
  email: string;
  address: string;
  cpe: string;
  cui: string;
  potencia: string;
  escalao: string;
  services: Service[];
  consumption: string;
  status: ClientStatus;
  ownerId: number | null;
  notes: string;
};

const empty = (ownerId: number | null): Form => ({
  name: "",
  nif: "",
  phone: "",
  email: "",
  address: "",
  cpe: "",
  cui: "",
  potencia: "",
  escalao: "",
  services: [],
  consumption: "",
  status: "em_espera",
  ownerId,
  notes: "",
});

/** `clientId`: null = fechado, 0 = novo, >0 = editar. */
export function ClientFormModal({ clientId, onClose }: { clientId: number | null; onClose: () => void }) {
  const me = useMe();
  const isAdmin = me.role === "admin";
  const { toast } = useFeedback();
  const isNew = clientId === 0;
  const isCallCenter = me.role === "call_center";
  const detail = useClient(clientId && clientId > 0 ? clientId : null);
  const canAssign = isAdmin || (isCallCenter && isNew);
  const users = useUserOptions();
  const create = useCreateClient();
  const update = useUpdateClient();
  const createReport = useCreateReport();
  const [form, setForm] = useState<Form>(empty(canAssign ? null : me.id));
  const [loadedId, setLoadedId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (clientId === 0) {
      setForm(empty(canAssign ? null : me.id));
      setLoadedId(0);
    } else if (clientId === null) setLoadedId(null);
  }, [clientId, canAssign, me.id]);

  // carrega a ficha apenas uma vez (não sobrescrever enquanto edita com o refetch automático)
  useEffect(() => {
    const d = detail.data;
    if (d && clientId && d.id === clientId && loadedId !== clientId) {
      setForm({
        name: d.name,
        nif: d.nif,
        phone: d.phone,
        email: d.email,
        address: d.address,
        cpe: d.cpe,
        cui: d.cui,
        potencia: d.potencia,
        escalao: d.escalao,
        services: d.services,
        consumption: d.consumption,
        status: d.status as ClientStatus,
        ownerId: d.ownerId,
        notes: d.notes,
      });
      setLoadedId(clientId);
    }
  }, [detail.data, clientId, loadedId]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const toggleService = (s: Service) =>
    set("services", form.services.includes(s) ? form.services.filter((x) => x !== s) : [...form.services, s]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (create.isPending || update.isPending || createReport.isPending) return;
    setError(null);
    if (isCallCenter && isNew && !form.ownerId) return setError("Escolha um responsável para o cliente.");
    if (!form.name.trim()) return setError("O nome / empresa é obrigatório.");
    const { ownerId, ...rest } = form;
    const payload = canAssign ? { ...rest, ownerId } : rest;
    try {
      if (isNew) await create.mutateAsync(payload);
      else await update.mutateAsync({ id: clientId!, ...payload });
      toast(isNew ? "Cliente criado." : "Cliente atualizado.");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const open = clientId !== null;
  const loading = !isNew && (detail.isLoading || loadedId !== clientId);
  const savingClient = create.isPending || update.isPending;
  const busy = savingClient || createReport.isPending;
  const reportClient = detail.data && detail.data.id === clientId && !detail.isError && (isAdmin || detail.data.ownerId === me.id)
    ? detail.data : undefined;

  return (
    <Modal open={open} onClose={onClose} title={isNew ? "Novo cliente" : "Ficha de cliente"} size="lg">
      {loading ? (
        detail.isError ? (
          <p className="py-10 text-center text-sm text-red-600">{errorMessage(detail.error)}</p>
        ) : (
          <div className="grid h-60 place-items-center text-primary">
            <Spinner className="size-6" />
          </div>
        )
      ) : (
        <>
          {reportClient && (
            <ClientReportAction key={reportClient.id} client={{ ...reportClient, status: reportClient.status as ClientStatus }}
              create={createReport} disabled={savingClient} assignmentChanged={form.ownerId !== reportClient.ownerId}
              onSaved={(status) => setForm((current) => ({ ...current, status }))} />
          )}
          <form onSubmit={save}>
            <fieldset className="min-w-0 space-y-4">
            <div>
              <label className="label" htmlFor="client-form-f1">Nome / Empresa *</label>
              <input aria-label="Nome / Empresa" id="client-form-f1" className="field" value={form.name} onChange={(e) => set("name", e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="client-form-f2">NIF</label>
                <input aria-label="NIF" id="client-form-f2" className="field" value={form.nif} onChange={(e) => set("nif", e.target.value)} inputMode="numeric" />
              </div>
              <div>
                <label className="label" htmlFor="client-form-f3">Telefone</label>
                <input aria-label="Telefone" id="client-form-f3" className="field" value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" />
              </div>
              <div>
                <label className="label" htmlFor="client-form-f4">Email</label>
                <input aria-label="Email" id="client-form-f4" className="field" value={form.email} onChange={(e) => set("email", e.target.value)} inputMode="email" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="client-form-f5">Morada</label>
              <input aria-label="Morada" id="client-form-f5" className="field" value={form.address} onChange={(e) => set("address", e.target.value)} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {([['cpe', 'CPE', 60], ['cui', 'CUI', 60], ['potencia', 'Potência', 80], ['escalao', 'Escalão', 80]] as const).map(([key, label, max]) => (
                <div key={key}>
                  <label className="label" htmlFor={`client-form-${key}`}>{label}</label>
                  <input aria-label={label} id={`client-form-${key}`} className="field" maxLength={max} value={form[key]} onChange={(e) => set(key, e.target.value)} />
                </div>
              ))}
            </div>
            <div>
              <p className="label">Serviços</p>
              <div className="flex flex-wrap gap-2">
                {SERVICES.map((s) => {
                  const on = form.services.includes(s);
                  return (
                    <button
                      type="button"
                      key={s}
                      onClick={() => toggleService(s)}
                      className={cn(
                        "h-9 rounded-lg border px-3.5 text-sm font-semibold transition",
                        on ? "border-primary bg-primary/10 text-primary" : "border-input text-muted-foreground hover:bg-muted",
                      )}
                      aria-pressed={on}
                    >
                      {on ? "✓ " : ""}
                      {SERVICE_LABEL[s]}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="label" htmlFor="client-form-f6">Consumo / fornecedor atual</label>
              <textarea aria-label="Consumo / fornecedor atual" id="client-form-f6"
                className="field"
                rows={2}
                value={form.consumption}
                onChange={(e) => set("consumption", e.target.value)}
                placeholder="Ex.: 6,9 kVA · 3 500 kWh/ano · EDP"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="client-form-f7">Estado</label>
                <select aria-label="Estado" id="client-form-f7" className="field" value={form.status} onChange={(e) => set("status", e.target.value as ClientStatus)}>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="client-form-f8">Comercial responsável</label>
                {canAssign ? (
                  <select aria-label="Comercial responsável" id="client-form-f8"
                    className="field"
                    value={form.ownerId ?? ""}
                    onChange={(e) => set("ownerId", e.target.value ? Number(e.target.value) : null)}
                  >
                    <option value="">{isCallCenter ? "— Escolher responsável —" : "— Sem comercial —"}</option>
                    {(users.data ?? []).filter((u) => !isCallCenter || u.role !== "call_center" || u.id === me.id).map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.id === me.id && isCallCenter ? `${u.name} (eu)` : u.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input aria-label="Comercial responsável" className="field" value={
                    !isCallCenter || detail.data?.ownerId === me.id ? me.name :
                      users.data?.find((u) => u.id === detail.data?.ownerId)?.name ?? "—"
                  } disabled />
                )}
              </div>
            </div>
            <div>
              <label className="label" htmlFor="client-form-f9">Notas</label>
              <textarea aria-label="Notas" id="client-form-f9" className="field" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
            </div>
            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
            </fieldset>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={busy}>
                {busy && <Spinner />}
                {isNew ? "Criar cliente" : "Guardar alterações"}
              </Button>
            </div>
          </form>

          {detail.data && detail.data.id === clientId && !detail.isError && (isAdmin || detail.data.ownerId === me.id) && (
            <section className="mt-5 border-t border-border pt-4">
              <Button asChild variant="outline">
                <a href={`/simuladores?cliente=${clientId}`} target="_blank" rel="noopener noreferrer"><Calculator /> Simular Fatura</a>
              </Button>
              <ClientSimulationPdfs key={`simulation-${clientId}`} clientId={detail.data.id} />
            </section>
          )}

          {detail.data && detail.data.id === clientId && !detail.isError && (isAdmin || detail.data.ownerId === me.id) && (
            <ClientScheduleAction
              key={clientId}
              clientId={detail.data.id}
              blockedReason={form.ownerId !== detail.data.ownerId
                ? "Guarde a alteração de responsável antes de marcar o contacto."
                : detail.data.ownerId === null
                  ? "Atribua e guarde um responsável na ficha antes de marcar o contacto."
                  : undefined}
            />
          )}

          {clientId !== null && clientId > 0 && !detail.isError && detail.data?.ownerId === me.id && (
            <ProposalAction key={`external-proposal-${clientId}`} clientId={clientId} />
          )}

          {!isNew && (isAdmin || detail.data?.ownerId === me.id) && (
            <div className="mt-6 border-t border-border pt-5">
              <h3 className="mb-3 flex items-center gap-2 font-bold">
                <History className="size-4 text-primary" /> Reports deste cliente
              </h3>
              {!detail.data?.reports.length ? (
                <p className="rounded-lg bg-muted/60 px-4 py-5 text-center text-sm text-muted-foreground">
                  Ainda não existem reports para este cliente.
                </p>
              ) : (
                <ol className="relative space-y-3 border-l-2 border-border pl-4">
                  {detail.data.reports.map((r) => (
                    <li key={r.id} className="relative">
                      <span className="absolute top-1.5 -left-[23px] size-3 rounded-full border-2 border-card bg-primary" />
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <StatusBadge status={r.status} />
                        <span className="font-semibold text-foreground">{r.authorName}</span>
                        <span>{formatDateTime(r.createdAt)}</span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed">{r.text}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
