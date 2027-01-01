import { brasiliaDateKey, coordinationPresetRange, validOperationalRange, type CoordinationPreset, type CoordinationRange } from "./coordinationPeriod";
import { clientDateBounds } from "./clientPeriods";
import { isOperationallyOpen as pending, isReportClosed, summarizeSurveys, resolvedInPeriod } from "./operationalMetrics";

export type DashboardTicket = {
  movideskId: number;
  supportMetrics?: { resolved: boolean };
  supportSpans?: { de: string; ate: string }[];
  ticketType?: number | null;
  owner?: string | null;
  status?: string | null;
  baseStatus?: string | null;
  createdDate: string;
  reopenedDate?: string | null;
  resolvedDate?: string | null;
  closedDate?: string | null;
  canceledDate?: string | null;
  surveyResponses?: { value: number; responseDate: string }[];
  satisfactionScore?: number | null;
  satisfactionComment?: string | null;
  satisfactionDate?: string | null;
};

export type Period = { start: Date; end: Date };
export type CardPreset = "global" | "day" | CoordinationPreset;
export type AgentMetric = "resolved" | "closed" | "evaluated";
export type AgentRow = { owner: string } & Record<AgentMetric, number>;
const dayMs = 86_400_000;

export function cardPeriod(preset: CardPreset, global: Period, dates: CoordinationRange, today: string) {
  if (preset === "global") return global;
  if (preset !== "day" && preset !== "custom") return clientDateBounds(coordinationPresetRange(preset, global.end));
  const range = preset === "day" ? { startDate: dates.endDate, endDate: dates.endDate } : dates;
  if (!validOperationalRange(range, today)) return null;
  return clientDateBounds(range);
}

const validDate = (value?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
};
export const ownerName = (ticket: DashboardTicket) => ticket.owner?.trim() || "Sem responsável";

export function agentCounts(ticket: DashboardTicket, period: Period) {
  const resolved = resolvedInPeriod(ticket, period);
  return {
    resolved: Number(resolved),
    closed: Number(resolved && isReportClosed(ticket)),
    evaluated: summarizeSurveys([ticket], period).measured,
  };
}

export function groupAgents(tickets: DashboardTicket[], period: Period) {
  const rows = new Map<string, AgentRow>();
  for (const ticket of tickets) {
    const counts = agentCounts(ticket, period);
    if (!counts.resolved && !counts.closed && !counts.evaluated) continue;
    const owner = ownerName(ticket);
    const row = rows.get(owner) ?? { owner, resolved: 0, closed: 0, evaluated: 0 };
    row.resolved += counts.resolved;
    row.closed += counts.closed;
    row.evaluated += counts.evaluated;
    rows.set(owner, row);
  }
  return [...rows.values()].sort((a, b) => b.resolved - a.resolved || b.closed - a.closed ||
    b.evaluated - a.evaluated || a.owner.localeCompare(b.owner, "pt-BR"));
}

// Both the chart and the ticket list use the same reconstructed activity interval.
function historicalInterval(ticket: DashboardTicket, today: Date) {
  const created = validDate(ticket.createdDate);
  if (!created) return null;
  const reopened = validDate(ticket.reopenedDate);
  const start = reopened && reopened > created ? reopened : created;
  if (pending(ticket)) return { start, end: today };
  const end = [ticket.resolvedDate, ticket.closedDate, ticket.canceledDate]
    .map(validDate)
    .filter((date): date is Date => Boolean(date && date >= start))
    .sort((a, b) => +a - +b)[0];
  return end ? { start, end: end < today ? end : today } : null;
}

export function inBacklog(ticket: DashboardTicket, day: Date, today: Date) {
  if (ticket.ticketType !== 2) return false;
  if (day >= today) return pending(ticket);
  if (ticket.supportSpans) {
    const key = brasiliaDateKey(day);
    return ticket.supportSpans.some(({ de, ate }) => de <= key && (!ate || key < ate));
  }
  const at = new Date(+day + dayMs - 1);
  const interval = historicalInterval(ticket, today);
  return Boolean(interval && interval.start <= at && at < interval.end);
}

// Include one comparison day even when the user selects a single date.
export function backlogSummary(tickets: DashboardTicket[], period: Period, todayKey: string) {
  const today = new Date(todayKey + "T00:00:00-03:00");
  const start = +period.start - dayMs;
  const days = Math.floor((+period.end - start) / dayMs) + 1;
  // Preserve the previous 3,660-day limit without silently truncating the selection.
  if (days > 3661 || days < 2) return null;
  const index = (date: Date) => Math.max(0, Math.min(days, Math.floor((+date - start) / dayMs)));
  const currentStart = index(today);
  const changes = new Int32Array(days + 1);

  for (const ticket of tickets) {
    if (ticket.ticketType !== 2) continue;
    if (currentStart < days && pending(ticket)) changes[currentStart]++;
    if (ticket.supportSpans) {
      for (const { de, ate } of ticket.supportSpans) {
        const first = index(new Date(de + "T00:00:00-03:00"));
        const last = ate ? Math.min(index(new Date(ate + "T00:00:00-03:00")), currentStart) : currentStart;
        if (last <= first) continue;
        changes[first]++;
        changes[last]--;
      }
      continue;
    }
    const interval = historicalInterval(ticket, today);
    if (!interval || interval.start >= interval.end) continue;
    changes[index(interval.start)]++;
    changes[index(interval.end)]--;
  }

  let total = 0;
  const points = Array.from({ length: days }, (_, index) => {
    total += changes[index];
    const date = new Date(start + index * dayMs);
    return { date, key: brasiliaDateKey(date), total };
  });
  const series = points.slice(1);
  const last = points.at(-1)!;
  const previous = points.at(-2)!;
  const peak = series.reduce((best, point) => point.total > best.total ? point : best);
  const mean = series.reduce((sum, point) => sum + point.total, 0) / series.length;
  return { series, last, previous, delta: last.total - previous.total, mean, peak, today };
}
