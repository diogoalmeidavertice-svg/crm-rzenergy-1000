import { useId } from "react";

export type ContactAppointment = { date: string; time: string };

export function ContactAppointmentFields({ value, onChange, disabled }: {
  value: ContactAppointment;
  onChange: (value: ContactAppointment) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="min-w-0">
        <label htmlFor={`${id}-date`} className="label">Data do contacto</label>
        <input id={`${id}-date`} aria-label="Data do contacto" className="field" type="date" required value={value.date} disabled={disabled} onChange={(e) => onChange({ ...value, date: e.target.value })} />
      </div>
      <div className="min-w-0">
        <label htmlFor={`${id}-time`} className="label">Hora do contacto</label>
        <input id={`${id}-time`} aria-label="Hora do contacto" className="field" type="time" required value={value.time} disabled={disabled} onChange={(e) => onChange({ ...value, time: e.target.value })} />
      </div>
    </div>
  );
}