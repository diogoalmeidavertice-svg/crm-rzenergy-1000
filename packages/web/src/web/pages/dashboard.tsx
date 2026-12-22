import { useState } from "react";
import { ArrowUpRight, CalendarClock, ChartNoAxesColumn, FileText, ListFilter, RotateCcw, Target, Users } from "lucide-react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";
import { PageHeader } from "../components/layout";
import { Spinner, StatusBadge } from "../components/status";
import { Button } from "../components/ui/button";
import { useDashboard } from "../queries/dashboard";
import { useUserOptions } from "../queries/users";
import { formatDateTime, parseISODate } from "../lib/format";
import { CLIENT_CONTACT_TITLE, STATUSES, STATUS_LABEL, type ClientStatus } from "../../api/shared/constants";

const number = new Intl.NumberFormat("pt-PT");
const shortDate = new Intl.DateTimeFormat("pt-PT", { day: "numeric", month: "short" });
const stateColor: Record<ClientStatus, string> = {
  em_espera: "bg-slate-400", em_tratamento: "bg-amber-400", em_negociacao: "bg-sky-500", adjudicado: "bg-emerald-500", nao_adjudicado: "bg-red-400",
};

function SectionHeader({ title, subtitle, to, label }: { title: string; subtitle: string; to?: string; label?: string }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
      <div><h2 className="font-bold">{title}</h2><p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p></div>
      {to && <Link to={to} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">{label}<ArrowUpRight className="size-3.5" /></Link>}
    </header>
  );
}

export default function DashboardPage() {
  const [owner, setOwner] = useState<"unassigned" | number>();
  const [status, setStatus] = useState<ClientStatus>();
  const users = useUserOptions();
  const overview = useDashboard(owner, status);
  const data = overview.data;
  const totals = data?.totals;
  const closed = (totals?.states.adjudicado ?? 0) + (totals?.states.nao_adjudicado ?? 0);
  const names = new Map(users.data?.map((u) => [u.id, u.name]));
  const stats = totals ? [
    { label: "Clientes", value: number.format(totals.clients), sub: "Na carteira selecionada", icon: Users, color: "bg-primary/10 text-primary" },
    { label: "Reports registados", value: number.format(totals.reports), sub: "Histórico dos clientes", icon: FileText, color: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
    { label: "Próximos eventos", value: number.format(totals.upcoming), sub: `${number.format(totals.events)} no calendário, no total`, icon: CalendarClock, color: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
    { label: "Taxa de adjudicação", value: closed ? `${number.format(Math.round(100 * totals.states.adjudicado / closed))}%` : "—", sub: `${number.format(totals.states.adjudicado)} adjudicados em ${number.format(closed)} casos fechados`, icon: Target, color: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  ] : [];

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Balanço de clientes, reports e agenda da equipa comercial." />
      <section aria-label="Filtros do dashboard" className="card rise mb-5 grid items-end gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <div><label className="label" htmlFor="dashboard-owner">Responsável</label>
          <select id="dashboard-owner" aria-label="Responsável" className="field" value={owner ?? ""} disabled={users.isLoading || users.isError} onChange={(e) => setOwner(e.target.value === "unassigned" ? "unassigned" : e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">Todos os responsáveis</option><option value="unassigned">Sem responsável</option>
            {(users.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
        <div><label className="label" htmlFor="dashboard-status">Estado do cliente</label>
          <select id="dashboard-status" aria-label="Estado do cliente" className="field" value={status ?? ""} onChange={(e) => setStatus(e.target.value ? e.target.value as ClientStatus : undefined)}>
            <option value="">Todos os estados</option>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
        <Button type="button" variant="outline" className="h-10" disabled={owner === undefined && status === undefined} onClick={() => { setOwner(undefined); setStatus(undefined); }}><RotateCcw /> Limpar filtros</Button>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground sm:col-span-3"><ListFilter className="size-3.5 shrink-0" /> Os filtros usam o responsável e o estado atuais da ficha. Eventos sem cliente são filtrados pelo titular do calendário.</p>
        {users.isError && <p className="text-xs text-red-700 dark:text-red-300 sm:col-span-3">Não foi possível carregar o filtro de responsáveis.</p>}
      </section>

      {overview.isLoading ? <output className="grid h-48 place-items-center text-primary"><span className="sr-only">A carregar o dashboard</span><Spinner className="size-6" /></output>
        : overview.isError || !data || !totals ? <div role="alert" className="card flex flex-wrap items-center gap-3 p-5 text-sm"><p>Não foi possível carregar o dashboard.</p><Button variant="outline" onClick={() => void overview.refetch()}>Tentar novamente</Button></div>
        : <div className="space-y-5" aria-busy={overview.isFetching}>
          <section aria-label="Indicadores" className="grid gap-3 min-[460px]:grid-cols-2 lg:grid-cols-4">
            {stats.map(({ label, value, sub, icon: Icon, color }) => (
              <div className="card rise p-4" key={label}>
                <div className="flex items-center gap-2.5"><span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", color)}><Icon className="size-4" /></span><h2 className="text-sm font-bold">{label}</h2></div>
                <p className="mt-3 font-display text-3xl leading-none font-extrabold tabular-nums" data-metric={label}>{value}</p>
                <p className="mt-2 text-xs text-muted-foreground">{sub}</p>
              </div>
            ))}
          </section>

          <div className="grid gap-5 xl:grid-cols-[1.1fr_1fr]">
            <section className="card rise overflow-hidden">
              <div className="brand-line h-1" />
              <SectionHeader title="Clientes por estado" subtitle="Distribuição das fichas selecionadas" />
              <div className="space-y-4 px-5 py-4">
                {STATUSES.map((s) => {
                  const value = totals.states[s];
                  const share = totals.clients ? 100 * value / totals.clients : 0;
                  return <div key={s}>
                    <div className="mb-1.5 flex items-center justify-between gap-2"><StatusBadge status={s} /><span className="text-sm font-bold tabular-nums">{number.format(value)} <span className="ml-1 text-xs font-medium text-muted-foreground">{number.format(Math.round(share))}%</span></span></div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className={cn("h-full rounded-full", stateColor[s])} style={{ width: `${share}%` }} /></div>
                  </div>;
                })}
                {totals.clients === 0 && <p className="text-xs text-muted-foreground">Nenhum cliente corresponde aos filtros.</p>}
              </div>
            </section>

            <section className="card rise overflow-hidden">
              <SectionHeader title="Próximos eventos" subtitle="A partir de hoje · até 5 eventos" to="/calendario" label="Abrir calendário" />
              {data.upcomingEvents.length ? <ul className="divide-y divide-border">
                {data.upcomingEvents.map((event) => (
                  <li key={event.id} className="flex items-center gap-3 px-5 py-2">
                    <div className="w-[72px] shrink-0 rounded-md bg-primary/10 px-2 py-1 text-center text-xs font-bold text-primary"><span className="block">{shortDate.format(parseISODate(event.date))}</span>{event.time && <span className="block text-[11px] font-semibold">{event.time}</span>}</div>
                    <div className="min-w-0"><p className="truncate text-sm font-semibold">{event.title === CLIENT_CONTACT_TITLE && event.client ? `Contacto — ${event.client}` : event.title}</p><p className="truncate text-xs text-muted-foreground">{[event.title === CLIENT_CONTACT_TITLE ? null : event.client, event.owner].filter(Boolean).join(" · ") || "Sem cliente associado"}</p></div>
                  </li>
                ))}
              </ul> : <p className="p-5 text-sm text-muted-foreground">Sem próximos eventos para estes filtros.</p>}
            </section>
          </div>

          <section className="card rise overflow-hidden">
            <SectionHeader title="Balanço por responsável" subtitle="Clientes e atividade da carteira atual" to="/clientes" label="Abrir clientes" />
            {data.team.length ? <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm">
              <thead className="bg-muted/60 text-xs text-muted-foreground"><tr>{["Responsável", "Clientes", "Adjudicados", "Reports", "Eventos", "Próximos eventos"].map((label, i) => <th key={label} scope="col" className={cn("px-4 py-3", i ? "text-right" : "pl-5")}>{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">{[...data.team].sort((a, b) => Number(a.ownerId === null) - Number(b.ownerId === null) || b.clients - a.clients).map((row) => (
                <tr key={row.ownerId ?? "unassigned"}>
                  <th scope="row" className="px-5 py-3 font-semibold">{row.ownerId === null ? "Sem responsável" : names.get(row.ownerId) ?? (users.isLoading ? "A carregar…" : "Utilizador indisponível")}</th>
                  {[row.clients, row.states.adjudicado, row.reports, row.events, row.upcoming].map((value, index) => <td className="px-4 py-3 text-right tabular-nums" key={index}>{number.format(value)}</td>)}
                </tr>
              ))}</tbody>
            </table></div> : <p className="flex gap-2 p-5 text-sm text-muted-foreground"><ChartNoAxesColumn className="size-4" /> Sem atividade para estes filtros.</p>}
          </section>

          <section className="card rise overflow-hidden">
            <SectionHeader title="Últimos reports" subtitle="Até 5 reports mais recentes dos clientes selecionados" to="/report" label="Abrir reports" />
            {data.recentReports.length ? <ul className="divide-y divide-border">{data.recentReports.map((report) => (
              <li key={report.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
                <span className="font-semibold">{report.client}</span><StatusBadge status={report.status} />
                <span className="text-xs text-muted-foreground sm:ml-auto">{report.author} · {formatDateTime(report.date)}</span>
              </li>
            ))}</ul> : <p className="p-5 text-sm text-muted-foreground">Ainda não há reports para estes filtros.</p>}
          </section>
        </div>}
    </>
  );
}
