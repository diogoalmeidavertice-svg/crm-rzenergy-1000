import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CalendarPlus, FileText, Send } from "lucide-react";
import { ContactAppointmentFields, type ContactAppointment } from "./contact-appointment-fields";
import { Button } from "./ui/button";
import { Spinner } from "./status";
import { useFeedback } from "./feedback";
import type { useCreateReport } from "../queries/reports";
import { errorMessage } from "../lib/api";
import { formatLongDate, todayISO } from "../lib/format";
import { STATUSES, STATUS_LABEL, type ClientStatus } from "../../api/shared/constants";

export function ClientReportAction({ client, create, disabled, assignmentChanged, onSaved }: {
  client: { id: number; status: ClientStatus; ownerId: number | null };
  create: ReturnType<typeof useCreateReport>;
  disabled: boolean;
  assignmentChanged: boolean;
  onSaved: (status: ClientStatus) => void;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(client.status);
  const [text, setText] = useState("");
  const [appointment, setAppointment] = useState<ContactAppointment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useFeedback();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(false);
  const busy = disabled || create.isPending;
  const scheduleBlocked = assignmentChanged
    ? "Guarde a alteração de responsável antes de agendar o contacto."
    : client.ownerId === null ? "O cliente precisa de um responsável para marcar um contacto." : null;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (open) textarea.current?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    setText("");
    setAppointment(null);
    setError(null);
    trigger.current?.focus();
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!text.trim()) return setError("Escreva o texto do report.");
    if (appointment && scheduleBlocked) return setError(scheduleBlocked);
    setError(null);
    try {
      await create.mutateAsync({ clientId: client.id, status, text, appointment: appointment ?? undefined });
      if (mounted.current) {
        onSaved(status);
        close();
      }
      toast(appointment
        ? `Report guardado. Contacto marcado para ${formatLongDate(appointment.date)}, às ${appointment.time}.`
        : "Report guardado. O estado do cliente foi atualizado.");
    } catch (err) {
      if (mounted.current) setError(errorMessage(err));
    }
  };

  return (
    <section className="mb-5 border-b border-border pb-4">
      <Button type="button" variant="outline" ref={trigger} aria-expanded={open} aria-controls={open ? id : undefined}
        disabled={busy} onClick={() => {
          if (open) close();
          else { setStatus(client.status); setOpen(true); }
        }}>
        <FileText /> REPORT
      </Button>
      {open && (
        <form id={id} aria-label="Novo report" onSubmit={save} className="mt-3 space-y-3 rounded-lg border border-border bg-muted/30 p-4">
          <div>
            <label className="label" htmlFor={`${id}-status`}>Estado do cliente</label>
            <select id={`${id}-status`} className="field" value={status} disabled={busy} onChange={(e) => setStatus(e.target.value as ClientStatus)}>
              {STATUSES.map((value) => <option key={value} value={value}>{STATUS_LABEL[value]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor={`${id}-text`}>Texto do report *</label>
            <textarea aria-label="Texto do report" id={`${id}-text`} ref={textarea} className="field" rows={4} required maxLength={10000} value={text} disabled={busy}
              onChange={(e) => setText(e.target.value)} placeholder="Contacto feito, proposta apresentada, próximos passos…" />
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input aria-label="Agendar próximo contacto" type="checkbox" className="size-4 accent-primary" checked={!!appointment} disabled={busy || (!!scheduleBlocked && !appointment)}
                onChange={(e) => setAppointment(e.target.checked ? { date: todayISO(), time: "" } : null)} />
              <CalendarPlus aria-hidden="true" className="size-4 text-primary" /> Agendar próximo contacto
            </label>
            {scheduleBlocked && <p className="text-xs text-muted-foreground">{scheduleBlocked}</p>}
            {appointment && <ContactAppointmentFields value={appointment} onChange={setAppointment} disabled={busy} />}
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancelar report</Button>
            <Button type="submit" disabled={busy || (!!appointment && !!scheduleBlocked)}>
              {busy ? <Spinner /> : <Send />} {appointment ? "Guardar report e agendar" : "Guardar report"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
