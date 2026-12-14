import { useMemo, useState } from "react";
import { CalendarClock, ChevronLeft, ChevronRight, Clock, Plus, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "../components/layout";
import { Button } from "../components/ui/button";
import { Spinner } from "../components/status";
import { useMe } from "../components/me";
import { EventFormModal, type EventDraft } from "../components/event-form";
import { useEvents, useUpcoming } from "../queries/events";
import { useUserOptions } from "../queries/users";
import { MONTHS, WEEKDAYS_SHORT, relativeDay, toISODate, todayISO } from "../lib/format";
import { CLIENT_CONTACT_TITLE } from "../../api/shared/constants";

type Ev = {
  id: number;
  title: string;
  date: string;
  time: string;
  clientId: number | null;
  clientName: string | null;
  ownerId: number;
  ownerName: string | null;
  notes: string;
};

const contactName = (event: Ev) => event.title === CLIENT_CONTACT_TITLE ? event.clientName : null;
const displayTitle = (event: Ev) => {
  const name = contactName(event);
  return name ? `Contacto — ${name}` : event.title;
};

// Cores para eventos de outros comerciais (o próprio usa sempre teal).
const PALETTE = [
  { chip: "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/50", dot: "bg-sky-500" },
  { chip: "bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/50", dot: "bg-orange-500" },
  { chip: "bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/50", dot: "bg-violet-500" },
  { chip: "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/50", dot: "bg-rose-500" },
  { chip: "bg-lime-500/15 text-lime-800 dark:text-lime-300 border-lime-500/50", dot: "bg-lime-500" },
  { chip: "bg-amber-400/15 text-amber-800 dark:text-amber-300 border-amber-500/50", dot: "bg-amber-500" },
];
const OWN = { chip: "bg-primary/12 text-teal-800 dark:text-teal-200 border-primary", dot: "bg-primary" };

export default function CalendarPage() {
  const me = useMe();
  const teamCalendar = me.role !== "comercial";
  const today = todayISO();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [ownerFilter, setOwnerFilter] = useState<number | null>(null);
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const users = useUserOptions();

  const cells = useMemo(() => {
    const start = new Date(cursor);
    start.setDate(1 - ((cursor.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursor]);
  const from = toISODate(cells[0]!);
  const to = toISODate(cells[41]!);
  // remove a última semana se for toda do mês seguinte
  const visible = cells[35]!.getMonth() !== cursor.getMonth() ? cells.slice(0, 35) : cells;

  const events = useEvents(from, to, teamCalendar ? ownerFilter : null);
  const upcoming = useUpcoming(today, teamCalendar ? ownerFilter : null);

  const colorIndex = useMemo(() => {
    const m = new Map<number, number>();
    (users.data ?? []).filter((u) => u.id !== me.id).forEach((u, i) => m.set(u.id, i % PALETTE.length));
    return m;
  }, [users.data, me.id]);
  const colorFor = (ownerId: number) => (ownerId === me.id ? OWN : PALETTE[colorIndex.get(ownerId) ?? 0]!);

  const byDay = useMemo(() => {
    const m = new Map<string, Ev[]>();
    for (const e of (events.data ?? []) as Ev[]) {
      const list = m.get(e.date) ?? [];
      list.push(e);
      m.set(e.date, list);
    }
    return m;
  }, [events.data]);

  const newEvent = (date: string) =>
    setDraft({
      title: "",
      date,
      time: "",
      clientId: null,
      ownerId: teamCalendar && ownerFilter ? ownerFilter : me.id,
      notes: "",
    });
  const openEvent = (e: Ev) =>
    setDraft({ id: e.id, title: e.title, date: e.date, time: e.time, clientId: e.clientId, ownerId: e.ownerId, notes: e.notes });

  const move = (delta: number) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + delta, 1));

  const legend = teamCalendar && !ownerFilter ? (users.data ?? []) : [];

  return (
    <>
      <PageHeader
        title="Calendário"
        subtitle={teamCalendar ? "Agenda de toda a equipa comercial." : "A sua agenda de contactos e reuniões."}
        actions={
          <>
            {teamCalendar && (
              <select
                aria-label="Filtrar calendário"
                className="field h-9 w-auto min-w-48"
                value={ownerFilter ?? ""}
                onChange={(e) => setOwnerFilter(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">Todos os calendários</option>
                {(users.data ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.id === me.id ? " (eu)" : ""}
                  </option>
                ))}
              </select>
            )}
            <Button onClick={() => newEvent(today)}>
              <Plus /> Novo evento
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="card rise overflow-hidden" style={{ animationDelay: "60ms" }}>
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <h2 className="mr-auto text-lg font-bold">
              {MONTHS[cursor.getMonth()]} <span className="font-medium text-muted-foreground">{cursor.getFullYear()}</span>
            </h2>
            {events.isFetching && events.isPlaceholderData && <Spinner className="text-primary" />}
            <Button variant="outline" size="icon-sm" onClick={() => move(-1)} aria-label="Mês anterior">
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const d = new Date();
                setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
              }}
            >
              Hoje
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => move(1)} aria-label="Mês seguinte">
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-7 border-b border-border bg-muted/50">
            {WEEKDAYS_SHORT.map((d, i) => (
              <div
                key={d}
                className={cn(
                  "py-2 text-center text-[11px] font-bold uppercase tracking-wider text-muted-foreground",
                  i >= 5 && "text-muted-foreground/70",
                )}
              >
                {d}
              </div>
            ))}
          </div>
          {events.isLoading ? (
            <div className="grid h-[420px] place-items-center text-primary">
              <Spinner className="size-6" />
            </div>
          ) : (
            <div className="grid grid-cols-7">
              {visible.map((d, i) => {
                const iso = toISODate(d);
                const inMonth = d.getMonth() === cursor.getMonth();
                const isToday = iso === today;
                const list = byDay.get(iso) ?? [];
                return (
                  <div
                    key={iso}
                    className={cn(
                      "group relative min-h-[76px] cursor-pointer border-border p-1 text-left transition-colors hover:bg-accent/50 sm:min-h-[108px] sm:p-1.5",
                      i % 7 !== 6 && "border-r",
                      i < visible.length - 7 && "border-b",
                      !inMonth && "bg-muted/35",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => newEvent(iso)}
                      aria-label={`Criar evento a ${iso}`}
                      className="absolute inset-0 z-0"
                    />
                    <div className="pointer-events-none relative mb-1 flex items-center justify-between">
                      <span
                        className={cn(
                          "grid size-6 place-items-center rounded-full text-xs font-semibold sm:size-7 sm:text-[13px]",
                          isToday && "bg-primary font-bold text-primary-foreground shadow-[0_0_0_3px] shadow-primary/20",
                          !isToday && !inMonth && "text-muted-foreground/50",
                        )}
                      >
                        {d.getDate()}
                      </span>
                      <Plus className="size-3.5 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
                    </div>
                    <div className="relative z-[1] space-y-0.5">
                      {list.slice(0, 3).map((e) => {
                        const c = colorFor(e.ownerId);
                        return (
                          <button
                            key={e.id}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              openEvent(e);
                            }}
                            title={`${e.time ? e.time + " · " : ""}${displayTitle(e)}${teamCalendar && e.ownerName ? " — " + e.ownerName : ""}`}
                            className={cn(
                              "relative block w-full truncate rounded border-l-2 px-1 py-0.5 text-left text-[10px] font-semibold leading-tight hover:brightness-95 sm:px-1.5 sm:text-[11px]",
                              c.chip,
                            )}
                          >
                            <span className="hidden sm:inline">{e.time && <span className="opacity-70">{e.time} </span>}</span>
                            {displayTitle(e)}
                          </button>
                        );
                      })}
                      {list.length > 3 && (
                        <div className="px-1 text-[10px] font-semibold text-muted-foreground">+{list.length - 3} mais</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {legend.length > 1 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-border px-4 py-3 text-xs text-muted-foreground">
              {legend.map((u) => (
                <span key={u.id} className="inline-flex items-center gap-1.5">
                  <span className={cn("size-2.5 rounded-full", colorFor(u.id).dot)} />
                  {u.name}
                  {u.id === me.id ? " (eu)" : ""}
                </span>
              ))}
            </div>
          )}
        </section>

        <aside className="card rise h-fit overflow-hidden" style={{ animationDelay: "120ms" }}>
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <CalendarClock className="size-4 text-primary" />
            <h2 className="font-bold">Próximos eventos</h2>
          </div>
          {upcoming.isLoading ? (
            <div className="grid h-40 place-items-center text-primary">
              <Spinner />
            </div>
          ) : !upcoming.data?.length ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              Sem eventos agendados.
              <br />
              Clique num dia para criar um.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {(upcoming.data as Ev[]).map((e) => {
                const c = colorFor(e.ownerId);
                const rel = relativeDay(e.date);
                const clientLabel = contactName(e) ? null : e.clientName;
                return (
                  <li key={e.id}>
                    <button onClick={() => openEvent(e)} className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60">
                      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", c.dot)} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-xs font-semibold">
                          <span className={cn(rel === "Hoje" ? "text-primary" : rel === "Amanhã" ? "text-orange-500" : "text-muted-foreground")}>
                            {rel}
                          </span>
                          {e.time && (
                            <span className="inline-flex items-center gap-1 text-muted-foreground">
                              <Clock className="size-3" />
                              {e.time}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-sm font-semibold">{displayTitle(e)}</span>
                        {(clientLabel || (teamCalendar && e.ownerName)) && (
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {clientLabel}
                            {clientLabel && teamCalendar && e.ownerName && " · "}
                            {teamCalendar && e.ownerName && (
                              <span className="inline-flex items-center gap-0.5">
                                <User className="inline size-3" /> {e.ownerName}
                              </span>
                            )}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>

      <EventFormModal draft={draft} onClose={() => setDraft(null)} />
    </>
  );
}
