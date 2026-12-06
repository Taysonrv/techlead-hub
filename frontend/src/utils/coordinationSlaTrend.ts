import { groupCoordinationTimeline, type CoordinationRange } from "./coordinationPeriod";

export type CoordinationSlaMeasurement = {
  movideskId: number;
  ticketCreatedAt?: string;
  taskCreatedAt?: string;
  taskConcludedAt?: string | null;
  supportPct: number;
  factoryPct: number | null;
  totalPct: number | null;
};

export type SlaMonthlyTrend = {
  month: string;
  label: string;
  total: number;
  concluded: number;
  supportWithinPct: number;
  factoryWithinPct: number;
  totalWithinPct: number;
};

const metricFields = {
  supportWithinPct: "supportPct",
  factoryWithinPct: "factoryPct",
  totalWithinPct: "totalPct",
} as const;

export type CoordinationSlaTrendMetric = keyof typeof metricFields;

export function measuredCoordinationSlaRows(rows: readonly CoordinationSlaMeasurement[], metric: CoordinationSlaTrendMetric, legacy = false) {
  const field = metricFields[metric];
  const requiresConclusion = metric === "totalWithinPct" || (legacy && metric === "factoryWithinPct");
  return rows.filter(row => Number.isFinite(row[field]) && (!requiresConclusion || Boolean(row.taskConcludedAt)));
}

function withinTarget(rows: readonly CoordinationSlaMeasurement[], metric: CoordinationSlaTrendMetric, legacy: boolean) {
  const eligible = measuredCoordinationSlaRows(rows, metric, legacy);
  const field = metricFields[metric];
  const within = eligible.filter(row => (row[field] ?? Infinity) <= 100).length;
  return eligible.length ? Math.round(within / eligible.length * 1_000) / 10 : null;
}

export function buildCoordinationSlaTrend(rows: readonly CoordinationSlaMeasurement[], range: CoordinationRange, monthly: SlaMonthlyTrend[] = []) {
  const hasTicketDates = rows.some(row => Number.isFinite(Date.parse(row.ticketCreatedAt ?? "")));
  const hasTaskDates = rows.some(row => Number.isFinite(Date.parse(row.taskCreatedAt ?? "")));
  const legacy = !hasTicketDates && hasTaskDates;
  const { grain, buckets } = groupCoordinationTimeline(rows, range, row => legacy ? row.taskCreatedAt : row.ticketCreatedAt);
  if (!hasTicketDates && !hasTaskDates && monthly.length) {
    const firstMonth = range.startDate.slice(0, 7);
    const lastMonth = range.endDate.slice(0, 7);
    const data = monthly.filter(row => row.month >= firstMonth && row.month <= lastMonth).map(row => ({
      month: row.month, label: row.label,
      supportWithinPct: row.total ? row.supportWithinPct : null,
      factoryWithinPct: row.concluded ? row.factoryWithinPct : null,
      totalWithinPct: row.concluded ? row.totalWithinPct : null,
    }));
    return { source: "monthly" as const, grain: "month" as const, buckets, data };
  }
  const data = buckets.map(bucket => ({
    month: bucket.startDate,
    label: bucket.label,
    supportWithinPct: withinTarget(bucket.items, "supportWithinPct", legacy),
    factoryWithinPct: withinTarget(bucket.items, "factoryWithinPct", legacy),
    totalWithinPct: withinTarget(bucket.items, "totalWithinPct", legacy),
  }));
  return { source: legacy ? "task" as const : "ticket" as const, grain, buckets, data };
}
