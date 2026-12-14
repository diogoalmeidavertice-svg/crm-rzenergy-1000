import { and, asc, count, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../database";
import * as T from "../database/schema";
import { adminOnly } from "../middleware/auth";
import { STATUSES } from "../shared/constants";

function agendaDate() {
  const parts = new Intl.DateTimeFormat("pt-PT", {
    timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = (key: string) => parts.find((part) => part.type === key)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export const dashboard = {
  overview: adminOnly.input(z.object({
    owner: z.union([z.number().int().positive(), z.literal("unassigned")]).optional(),
    status: z.enum(STATUSES).optional(),
  })).handler(async ({ input }) => {
    const { owner, status } = input;
    // Nos eventos com cliente, agrupa pela carteira atual. Nos restantes, pelo titular do evento.
    const eventOwner = sql<number | null>`case when ${T.clients.id} is null then ${T.events.ownerId} else ${T.clients.ownerId} end`;
    const filterOwner = (column: typeof T.clients.ownerId | typeof eventOwner) =>
      owner === "unassigned" ? isNull(column) : owner ? eq(column, owner) : undefined;
    const statusFilter = status ? eq(T.clients.status, status) : undefined;
    const clientFilter = and(filterOwner(T.clients.ownerId), statusFilter);
    const eventFilter = and(filterOwner(eventOwner), statusFilter);
    const upcoming = gte(T.events.date, agendaDate());

    const [clientTotals, reportTotals, eventTotals, recentReports, upcomingEvents] = await db.batch([
      db.select({ ownerId: T.clients.ownerId, status: T.clients.status, total: count() })
        .from(T.clients).where(clientFilter).groupBy(T.clients.ownerId, T.clients.status),
      db.select({ ownerId: T.clients.ownerId, total: count() }).from(T.reports)
        .innerJoin(T.clients, eq(T.clients.id, T.reports.clientId)).where(clientFilter).groupBy(T.clients.ownerId),
      db.select({ ownerId: eventOwner, total: count(), upcoming: count(sql`case when ${upcoming} then 1 end`) }).from(T.events)
        .leftJoin(T.clients, eq(T.clients.id, T.events.clientId)).where(eventFilter).groupBy(eventOwner),
      db.select({ id: T.reports.id, client: T.clients.name, author: T.reports.authorName, status: T.reports.status, date: T.reports.createdAt })
        .from(T.reports).innerJoin(T.clients, eq(T.clients.id, T.reports.clientId)).where(clientFilter)
        .orderBy(desc(T.reports.createdAt), desc(T.reports.id)).limit(5),
      db.select({ id: T.events.id, title: T.events.title, date: T.events.date, time: T.events.time, client: T.clients.name, owner: T.users.name })
        .from(T.events).leftJoin(T.clients, eq(T.clients.id, T.events.clientId)).leftJoin(T.users, eq(T.users.id, T.events.ownerId))
        .where(and(eventFilter, upcoming)).orderBy(asc(T.events.date), asc(T.events.time), asc(T.events.id)).limit(5),
    ]);

    const states = () => Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<(typeof STATUSES)[number], number>;
    const init = (ownerId: number | null) => ({ ownerId, clients: 0, reports: 0, events: 0, upcoming: 0, states: states() });
    const totals = init(null);
    const team = new Map<number | null, ReturnType<typeof init>>();
    function row(ownerId: number | null) {
      const existing = team.get(ownerId);
      if (existing) return existing;
      const next = init(ownerId);
      team.set(ownerId, next);
      return next;
    }
    for (const r of clientTotals) {
      const person = row(r.ownerId);
      person.clients += r.total;
      totals.clients += r.total;
      const s = STATUSES.find((v) => v === r.status);
      if (s) {
        person.states[s] += r.total;
        totals.states[s] += r.total;
      }
    }
    for (const r of reportTotals) {
      row(r.ownerId).reports += r.total;
      totals.reports += r.total;
    }
    for (const r of eventTotals) {
      const person = row(r.ownerId);
      person.events += r.total;
      person.upcoming += r.upcoming;
      totals.events += r.total;
      totals.upcoming += r.upcoming;
    }
    return { totals, team: Array.from(team.values()), recentReports, upcomingEvents };
  }),
};