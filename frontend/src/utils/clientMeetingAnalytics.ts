import { clientDateBounds, previousClientRange } from "./clientPeriods";
import { groupCoordinationTimeline, type CoordinationRange } from "./coordinationPeriod";
import { buildOperationalCohorts } from "./operationalMetrics";
import { calculateTimestampSla } from "./timestampSla";

export type WeeklyTicket = {
  id: number;
  movideskId: number;
  subject: string;
  client: string | null;
  owner: string | null;
  category: string | null;
  urgency: string | null;
  status: string | null;
  baseStatus: string | null;
  ticketType?: number | null;
  isWithSimer?: boolean;
  canceledDate?: string | null;
  createdDate: string;
  resolvedDate?: string | null;
  closedDate?: string | null;
  firstResponseDate?: string | null;
  firstResponseDueDate?: string | null;
  dueDate?: string | null;
  satisfactionScore?: number | null;
  satisfactionDate?: string | null;
  resolvedInFirstCall?: boolean | null;
  reopenedDate?: string | null;
};

type Comparison<T> = {
  current: number;
  previous: number;
  difference: number;
  rate: number | null;
  currentTickets: T[];
  previousTickets: T[];
};

function compare<T>(currentTickets: T[], previousTickets: T[]): Comparison<T> {
  const current = currentTickets.length;
  const previous = previousTickets.length;
  return {
    current, previous, difference: current - previous,
    rate: previous ? Math.round((current - previous) / previous * 1000) / 10 : null,
    currentTickets, previousTickets,
  };
}

function group<T extends WeeklyTicket>(rows: T[], getKey: (row: T) => string) {
  const grouped = new Map<string, { name: string; value: number; tickets: T[] }>();
  for (const ticket of rows) {
    const name = getKey(ticket).trim() || "Não informado";
    const entry = grouped.get(name) ?? { name, value: 0, tickets: [] };
    entry.value++;
    entry.tickets.push(ticket);
    grouped.set(name, entry);
  }
  return [...grouped.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "pt-BR"));
}

export const isClientBug = (ticket: WeeklyTicket) => ticket.category?.trim().toLocaleLowerCase("pt-BR") === "bug";
const pendingStatuses: Record<string, string> = { New: "Novo", InAttendance: "Em atendimento", Stopped: "Parado" };

export function buildClientMeetingAnalytics<T extends WeeklyTicket>(
  tickets: T[], range: CoordinationRange, snapshotDate = new Date(),
) {
  const valid = tickets.filter(ticket => ticket.isWithSimer === true);
  const bounds = clientDateBounds(range);
  const current = buildOperationalCohorts(valid, bounds, "allImported");
  const previousRange = previousClientRange(range);
  const previous = buildOperationalCohorts(valid, clientDateBounds(previousRange), "allImported");
  const pending = current.pendingInPeriod;
  const pendingAge = (ticket: T) => {
    // A idade é medida no snapshot atual; o intervalo seleciona as datas de abertura.
    const elapsed = Math.floor((snapshotDate.getTime() - Date.parse(ticket.createdDate)) / 86_400_000);
    if (elapsed < 0) return "Data de abertura futura";
    if (elapsed <= 7) return "Até 7 dias";
    if (elapsed <= 30) return "8 a 30 dias";
    if (elapsed <= 90) return "31 a 90 dias";
    return "Mais de 90 dias";
  };
  const inRange = (value: string | null | undefined) => {
    const timestamp = Date.parse(value ?? "");
    return timestamp >= bounds.start.getTime() && timestamp <= bounds.end.getTime();
  };
  const firstCallMeasured = current.resolved.filter(ticket => typeof ticket.resolvedInFirstCall === "boolean");
  const firstCallCount = firstCallMeasured.filter(ticket => ticket.resolvedInFirstCall === true).length;
  const surveys = valid.filter(ticket => typeof ticket.satisfactionScore === "number"
    && ticket.satisfactionScore >= 1 && ticket.satisfactionScore <= 5);
  const csatTickets = surveys.filter(ticket => inRange(ticket.satisfactionDate));
  const csatPositive = csatTickets.filter(ticket => (ticket.satisfactionScore ?? 0) >= 4).length;

  return {
    range,
    previousRange,
    opened: compare(current.entries, previous.entries),
    resolved: compare(current.resolved, previous.resolved),
    closed: current.closed,
    bug: compare(current.entries.filter(isClientBug), previous.entries.filter(isClientBug)),
    pending,
    pendingByClient: group(pending, ticket => ticket.client || "Sem cliente"),
    pendingByOwner: group(pending, ticket => ticket.owner || "Sem responsável"),
    pendingByAge: group(pending, pendingAge),
    pendingByStatus: group(pending, ticket => pendingStatuses[ticket.baseStatus ?? ""] ?? ticket.status ?? "Outro"),
    responseSla: calculateTimestampSla(current.entries, "response"),
    solutionSla: calculateTimestampSla(current.resolved, "solution"),
    firstCall: {
      count: firstCallCount, measured: firstCallMeasured.length, eligible: current.resolved.length, tickets: firstCallMeasured,
      percentage: firstCallMeasured.length ? Math.round(firstCallCount / firstCallMeasured.length * 1000) / 10 : null,
    },
    csat: {
      positive: csatPositive, measured: csatTickets.length, tickets: csatTickets,
      percentage: csatTickets.length ? Math.round(csatPositive / csatTickets.length * 1000) / 10 : null,
    },
    reopened: valid.filter(ticket => inRange(ticket.reopenedDate)),
  };
}

export type ClientMeetingAnalytics<T extends WeeklyTicket = WeeklyTicket> = ReturnType<typeof buildClientMeetingAnalytics<T>>;

export function clientAnalyticsByRange<T extends WeeklyTicket>(tickets: T[]) {
  const cache = new Map<string, ClientMeetingAnalytics<T>>();
  const snapshot = new Date();
  return (range: CoordinationRange) => {
    const key = range.startDate + "/" + range.endDate;
    const cached = cache.get(key);
    if (cached) return cached;
    const analysis = buildClientMeetingAnalytics(tickets, range, snapshot);
    cache.set(key, analysis);
    return analysis;
  };
}

export function clientMovementTimeline<T extends WeeklyTicket>(analysis: ClientMeetingAnalytics<T>) {
  const { opened, resolved, pending, range } = analysis;
  const pendingIds = new Set(pending.map(ticket => ticket.id));
  const events = [
    ...opened.currentTickets.map(ticket => ({ ticket, date: ticket.createdDate, kind: "opened" as const })),
    ...resolved.currentTickets.map(ticket => ({ ticket, date: ticket.resolvedDate ?? "", kind: "resolved" as const })),
  ];
  const { buckets } = groupCoordinationTimeline(events, range, event => event.date);
  return buckets.map(bucket => {
    const opened = bucket.items.filter(event => event.kind === "opened").map(event => event.ticket);
    const resolved = bucket.items.filter(event => event.kind === "resolved").map(event => event.ticket);
    return {
      key: bucket.startDate,
      label: bucket.label,
      opened,
      resolved,
      bugs: opened.filter(isClientBug),
      pending: opened.filter(ticket => pendingIds.has(ticket.id)),
    };
  });
}
