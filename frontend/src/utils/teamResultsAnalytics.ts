import { buildOperationalCohorts, isOperationallyOpen, isTicketCancelled, summarizeSurveys,
  type OperationalMetricTicket, type OperationalPeriod, type SatisfactionFields } from './operationalMetrics';
import { solutionDeadline } from './workspaceTools';
import { calculateTimestampSla } from './timestampSla';

export type TeamTicket = OperationalMetricTicket & SatisfactionFields & {
  id?: number;
  movideskId: number;
  owner?: string | null;
  urgency?: string | null;
  firstResponseDate?: string | null;
  firstResponseDueDate?: string | null;
  dueDate?: string | null;
  slaSolutionDueDate?: string | null;
  slaPaused?: boolean | null;
  category?: string | null;
};

export const periodLabels = {
  week: "Esta semana", lastWeek: "Semana passada", day: "Hoje", month: "Este mês",
  lastMonth: "Mês passado", semester: "Este semestre", year: "Este ano", custom: "Personalizado",
};
export type TeamPeriod = keyof typeof periodLabels;
const DAY = 86_400_000;
const zone = 'America/Sao_Paulo';
const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit' });
export const localDateKey = (date: Date) => calendar.format(date);
const midnight = (key: string) => new Date(key + 'T00:00:00-03:00');
const shift = (date: Date, days: number) => new Date(date.getTime() + days * DAY);

export function teamPeriodRange(period: TeamPeriod, from: string, to: string, reference: Date): OperationalPeriod | null {
  const today = midnight(localDateKey(reference));
  const start = new Date(today);
  const weekday = (today.getUTCDay() + 6) % 7;
  if (period === 'custom') {
    const valid = (key: string) => /^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(+midnight(key)) && localDateKey(midnight(key)) === key;
    if (!valid(from) || !valid(to) || from > to || midnight(to) > today) return null;
    return { start: midnight(from), end: new Date(+shift(midnight(to), 1) - 1) };
  }
  if (period === 'lastWeek') {
    return { start: shift(today, -weekday - 7), end: new Date(+shift(today, -weekday) - 1) };
  }
  if (period === 'lastMonth') {
    start.setUTCDate(1);
    const end = new Date(+start - 1);
    start.setUTCMonth(start.getUTCMonth() - 1);
    return { start, end };
  }
  if (period === 'week') start.setUTCDate(start.getUTCDate() - weekday);
  if (period === 'month') start.setUTCDate(1);
  if (period === 'semester') start.setUTCMonth(start.getUTCMonth() < 6 ? 0 : 6, 1);
  if (period === 'year') start.setUTCMonth(0, 1);
  return { start, end: new Date(+shift(today, 1) - 1) };
}

function comparisonRange(start: Date, end: Date, period: TeamPeriod) {
  // Segunda a terça deve comparar com os mesmos dias da semana anterior.
  if (period === 'week') return { start: shift(start, -7), end: shift(end, -7) };
  if (period === 'lastMonth') return teamPeriodRange('lastMonth', '', '', start)!;
  return { start: new Date(+start - (+end - +start + 1)), end: new Date(+start - 1) };
}

export const withinTeamPeriod = (raw: string | null | undefined, start: Date, end: Date) => {
  const time = Date.parse(raw ?? '');
  return time >= +start && time <= +end;
};

export type TeamTimelineBucket = OperationalPeriod & { label: string; date: string; abertos: number; resolvidos: number };
export function buildTeamTimeline<T extends TeamTicket>(opened: T[], resolved: T[], start: Date, end: Date) {
  const days = Math.ceil((+end - +start + 1) / DAY);
  const grain = days > 400 ? 'month' : days > 70 ? 'week' : 'day';
  const buckets: TeamTimelineBucket[] = [];
  const format = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, ...(grain === 'month'
    ? { month:'short', year:'2-digit' } as const : { day:'2-digit', month:'2-digit' } as const) });
  for (let cursor = start; cursor <= end;) {
    const next = midnight(localDateKey(cursor));
    if (grain === 'month') next.setUTCMonth(next.getUTCMonth() + 1, 1);
    else next.setUTCDate(next.getUTCDate() + (grain === 'week' ? 7 : 1));
    const until = new Date(Math.min(+end, +next - 1));
    buckets.push({ date: localDateKey(cursor), label: format.format(cursor), start: cursor, end: until, abertos: 0, resolvidos: 0 });
    cursor = next;
  }
  const count = (rows: T[], field: 'createdDate' | 'resolvedDate', key: 'abertos' | 'resolvidos') => {
    for (const row of rows) {
      const time = Date.parse(row[field] ?? '');
      const bucket = buckets.find(b => time >= +b.start && time <= +b.end);
      if (bucket) bucket[key]++;
    }
  };
  count(opened, 'createdDate', 'abertos');
  count(resolved, 'resolvedDate', 'resolvidos');
  return { buckets, grain };
}

export const ownerName = (ticket: TeamTicket) => ticket.owner?.trim() || 'Sem responsável';

export function teamAttention<T extends TeamTicket>(backlog: T[], reference: Date) {
  const active = backlog.filter(t => isOperationallyOpen(t) && !isTicketCancelled(t));
  const critical = active.filter(t => /^cr[ií]tic[ao]$/i.test(t.urgency?.trim() ?? ''));
  const overdue = active.filter(t => {
    const due = Date.parse(solutionDeadline({ ...t, dueDate: t.dueDate ?? null }) ?? '');
    return t.slaPaused === false && due >= Date.parse(t.createdDate) && due < +reference;
  });
  const unassigned = active.filter(t => !t.owner?.trim());
  const stopped = active.filter(t => t.baseStatus?.trim().toLowerCase() === 'stopped');
  const unique = [...new Set([...critical, ...overdue, ...unassigned, ...stopped])];
  return { critical, overdue, unassigned, stopped, unique };
}

export function buildTeamResults<T extends TeamTicket>(scope: T[], start: Date, end: Date, period: TeamPeriod | OperationalPeriod | null = 'custom') {
  const publicTickets = scope.filter(t => t.ticketType === 2);
  const { entries: opened, resolved, closed, backlog, pendingInPeriod: pendingOpened } =
    buildOperationalCohorts(publicTickets, { start, end }, 'allImported');
  const previousRange = period && typeof period !== 'string' ? period : comparisonRange(start, end, period ?? 'custom');
  const previous = buildOperationalCohorts(publicTickets, previousRange, 'allImported');
  const responseSla = calculateTimestampSla(opened, 'response');
  const solutionSla = calculateTimestampSla(resolved, 'solution');
  const stopped = backlog.filter(t => t.baseStatus?.trim().toLowerCase() === 'stopped');
  const agents = new Map<string, { name: string; opened: number; resolved: number; backlog: number }>();
  for (const [key, rows] of Object.entries({ opened, resolved, backlog }) as ['opened'|'resolved'|'backlog', T[]][]) {
    for (const ticket of rows) {
      const name = ownerName(ticket);
      const agent = agents.get(name) ?? { name, opened: 0, resolved: 0, backlog: 0 };
      agent[key]++;
      agents.set(name, agent);
    }
  }
  const csat = summarizeSurveys(publicTickets, { start, end });
  const timeline = buildTeamTimeline(opened, resolved, start, end);
  return {
    opened, resolved, closed, backlog, pendingOpened, stopped, responseSla, solutionSla, csat, previous,
    missingType: scope.filter(t => t.ticketType == null && isOperationallyOpen(t)).length,
    team: [...agents.values()].sort((a,b) => b.resolved - a.resolved || a.name.localeCompare(b.name,'pt-BR')),
    chart: timeline.buckets, grain: timeline.grain, satisfaction: csat.tickets, satisfactionCount: csat.measured, good: csat.positive,
    comparison: { available: period !== null, previousStart: previousRange.start, previousEnd: previousRange.end,
      opened: previous.entries.length, resolved: previous.resolved.length, closed: previous.closed.length },
  };
}

// O responsável é o atual em todos os indicadores, inclusive nos acumulados.
export function ownerBreakdown<T extends TeamTicket>(metrics: { name: string; color: string; tickets: T[] }[],
  selected: string[], hidden: string[], orderBy: string) {
  const names = new Set<string>();
  const columns = metrics.map(({ name, color, tickets }) => {
    const byOwner = new Map<string, T[]>();
    let total = 0;
    for (const ticket of tickets) {
      const owner = ownerName(ticket);
      if (selected.length && !selected.includes(owner)) continue;
      names.add(owner);
      const entries = byOwner.get(owner) ?? [];
      entries.push(ticket);
      byOwner.set(owner, entries);
      total++;
    }
    return { name, color, total, byOwner };
  });
  const visible = columns.filter(c => !hidden.includes(c.name));
  const sort = visible.find(c => c.name === orderBy) ?? visible[0];
  const count = (name: string) => sort?.byOwner.get(name)?.length ?? 0;
  const owners = (selected.length ? [...selected] : [...names]).sort((a, b) =>
    count(b) - count(a) || a.localeCompare(b, "pt-BR"));
  const peak = visible.reduce((max, c) => Math.max(max, ...owners.map(name => c.byOwner.get(name)?.length ?? 0)), 1);
  return { columns, visible, owners, peak, sortedBy: sort?.name };
}
