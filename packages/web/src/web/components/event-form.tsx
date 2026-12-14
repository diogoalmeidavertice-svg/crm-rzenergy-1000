import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Modal } from "./ui/modal";
import { Button } from "./ui/button";
import { Spinner } from "./status";
import { useMe } from "./me";
import { useFeedback } from "./feedback";
import { useClientOptions } from "../queries/clients";
import { useUserOptions } from "../queries/users";
import { useCreateEvent, useDeleteEvent, useUpdateEvent } from "../queries/events";
import { errorMessage } from "../lib/api";
import { formatLongDate } from "../lib/format";

export type EventDraft = {
  id?: number;
  title: string;
  date: string;
  time: string;
  clientId: number | null;
  ownerId: number;
  notes: string;
};

export function EventFormModal({
  draft,
  onClose,
}: {
  draft: EventDraft | null;
  onClose: () => void;
}) {
  const me = useMe();
  const teamCalendar = me.role !== "comercial";
  const readOnly = me.role === "call_center" && !!draft?.id;
  const { toast, confirm } = useFeedback();
  const [form, setForm] = useState<EventDraft | null>(draft);
  const [error, setError] = useState<string | null>(null);
  const clients = useClientOptions();
  const users = useUserOptions();
  const create = useCreateEvent();
  const update = useUpdateEvent();
  const del = useDeleteEvent();

  useEffect(() => {
    setForm(draft);
    setError(null);
  }, [draft]);

  if (!form) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const set = <K extends keyof EventDraft>(k: K, v: EventDraft[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const busy = create.isPending || update.isPending || del.isPending;

  const clientList = (clients.data ?? []).filter(
    (c) => !teamCalendar || c.ownerId === form.ownerId || c.id === form.clientId,
  );

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setError(null);
    if (!form.title.trim()) return setError("Indique o título.");
    if (!form.date) return setError("Indique a data.");
    const payload = {
      title: form.title,
      date: form.date,
      time: form.time,
      clientId: form.clientId,
      notes: form.notes,
      ...(teamCalendar ? { ownerId: form.ownerId } : {}),
    };
    try {
      if (form.id) await update.mutateAsync({ id: form.id, ...payload });
      else await create.mutateAsync(payload);
      toast(form.id ? "Evento atualizado." : "Evento criado.");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const remove = async () => {
    if (!form.id || readOnly) return;
    const ok = await confirm({
      title: "Apagar evento",
      message: (
        <>
          Tem a certeza que quer apagar o evento <b className="text-foreground">{form.title}</b>? Esta ação não pode ser
          desfeita.
        </>
      ),
      confirmLabel: "Apagar",
      danger: true,
    });
    if (!ok) return;
    try {
      await del.mutateAsync({ id: form.id });
      toast("Evento apagado.");
      onClose();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  return (
    <Modal open onClose={onClose} title={form.id ? (readOnly ? "Evento · Só leitura" : "Editar evento") : "Novo evento"}>
      {form.date && <p className="-mt-1 mb-4 text-sm capitalize text-muted-foreground">{formatLongDate(form.date)}</p>}
      <form onSubmit={save}>
        <fieldset disabled={readOnly} className="min-w-0 space-y-4">
        <div>
          <label className="label" htmlFor="event-form-f1">Título *</label>
          <input aria-label="Título" id="event-form-f1" className="field" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Ex.: Reunião de proposta" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="event-form-f2">Data *</label>
            <input aria-label="Data" id="event-form-f2" type="date" className="field" value={form.date} onChange={(e) => set("date", e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="event-form-f3">Hora</label>
            <input aria-label="Hora" id="event-form-f3" type="time" className="field" value={form.time} onChange={(e) => set("time", e.target.value)} />
          </div>
        </div>
        {teamCalendar && (
          <div>
            <label className="label" htmlFor="event-form-f4">Responsável</label>
            <select aria-label="Responsável" id="event-form-f4"
              className="field"
              value={form.ownerId}
              onChange={(e) => {
                const ownerId = Number(e.target.value);
                setForm((f) => {
                  if (!f) return f;
                  const keep = (clients.data ?? []).find((c) => c.id === f.clientId)?.ownerId === ownerId;
                  return { ...f, ownerId, clientId: keep ? f.clientId : null };
                });
              }}
            >
              {(users.data ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                  {u.id === me.id ? " (eu)" : ""}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="label" htmlFor="event-form-f5">Cliente associado</label>
          <select aria-label="Cliente associado" id="event-form-f5"
            className="field"
            value={form.clientId ?? ""}
            onChange={(e) => set("clientId", e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">— Sem cliente —</option>
            {clientList.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="event-form-f6">Notas</label>
          <textarea aria-label="Notas" id="event-form-f6" className="field" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>
        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        </fieldset>
        <div className="mt-4 flex items-center gap-2 pt-1">
          {form.id && !readOnly && (
            <Button type="button" variant="ghost" className="text-red-600 hover:bg-red-500/10 hover:text-red-600" onClick={remove} disabled={busy}>
              <Trash2 /> Apagar
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {readOnly ? "Fechar evento" : "Cancelar"}
            </Button>
            {!readOnly && <Button type="submit" disabled={busy}>
              {(create.isPending || update.isPending) && <Spinner />}
              Guardar
            </Button>}
          </div>
        </div>
      </form>
    </Modal>
  );
}
