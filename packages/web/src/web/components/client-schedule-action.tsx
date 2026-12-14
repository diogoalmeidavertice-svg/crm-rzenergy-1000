import { useId, useState, type FormEvent } from "react";
import { CalendarPlus } from "lucide-react";
import { errorMessage } from "../lib/api";
import { formatLongDate, todayISO } from "../lib/format";
import { useScheduleContact } from "../queries/events";
import { Spinner } from "./status";
import { Button } from "./ui/button";

export function ClientScheduleAction({ clientId, blockedReason }: { clientId: number; blockedReason?: string }) {
  const id = useId();
  const schedule = useScheduleContact();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(todayISO);
  const [time, setTime] = useState("");
  const [confirmation, setConfirmation] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (blockedReason || schedule.isPending || !date || !time) return;
    try {
      await schedule.mutateAsync({ clientId, date, time });
      setConfirmation(`Contacto marcado na agenda para ${formatLongDate(date)}, às ${time}.`);
      setOpen(false);
    } catch {
      // A mutação mantém o erro visível no formulário.
    }
  };

  return (
    <section aria-label="Agendamento de contacto" className="mt-5 rounded-lg border border-border bg-muted/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <p className="flex-1 text-sm text-muted-foreground">
          {blockedReason ?? "Marcar um contacto na agenda do responsável pelo cliente."}
        </p>
        <Button type="button" variant="outline" aria-expanded={open} disabled={!!blockedReason || schedule.isPending} onClick={() => {
          if (!open) {
            schedule.reset();
            setDate(todayISO());
            setTime("");
            setConfirmation("");
          }
          setOpen(!open);
        }}>
          <CalendarPlus /> Marcar Agendamento
        </Button>
      </div>
      <output className={confirmation ? "mt-2 block text-sm font-semibold text-primary" : "sr-only"}>{confirmation}</output>
      {open && (
        <form className="mt-3 space-y-3" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor={`${id}-date`} className="label">Data do contacto</label>
              <input id={`${id}-date`} aria-label="Data do contacto" className="field" type="date" required value={date} disabled={schedule.isPending} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="min-w-0">
              <label htmlFor={`${id}-time`} className="label">Hora do contacto</label>
              <input id={`${id}-time`} aria-label="Hora do contacto" className="field" type="time" required value={time} disabled={schedule.isPending} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>
          {schedule.isError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{errorMessage(schedule.error)}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={schedule.isPending} onClick={() => setOpen(false)}>Cancelar agendamento</Button>
            <Button type="submit" disabled={!!blockedReason || schedule.isPending}>
              {schedule.isPending && <Spinner />}
              {schedule.isPending ? "A marcar…" : "Confirmar agendamento"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}