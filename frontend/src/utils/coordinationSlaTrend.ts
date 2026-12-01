import { groupCoordinationTimeline, type CoordinationRange } from "./coordinationPeriod";

export type CoordinationSlaMeasurement = {
  movideskId: number;
  ticketCreatedAt?: string;
  taskConcludedAt?: string | null;
  supportPct: number;
  factoryPct: number | null;
  totalPct: number | null;
};

const metricFields = {
  supportWithinPct: "supportPct",
  factoryWithinPct: "factoryPct",
  totalWithinPct: "totalPct",
} as const;

export type CoordinationSlaTrendMetric = keyof typeof metricFields;

export function measuredCoordinationSlaRows(rows: readonly CoordinationSlaMeasurement[], metric: CoordinationSlaTrendMetric) {
  const field = metricFields[metric];
  return rows.filter(row => Number.isFinite(row[field]) && (metric !== "totalWithinPct" || Boolean(row.taskConcludedAt)));
}

function withinTarget(rows: readonly CoordinationSlaMeasurement[], metric: CoordinationSlaTrendMetric) {
  const eligible = measuredCoordinationSlaRows(rows, metric);
  const field = metricFields[metric];
  const within = eligible.filter(row => (row[field] ?? Infinity) <= 100).length;
  return eligible.length ? Math.round(within / eligible.length * 1_000) / 10 : null;
}

export function buildCoordinationSlaTrend(rows: readonly CoordinationSlaMeasurement[], range: CoordinationRange) {
  const { grain, buckets } = groupCoordinationTimeline(rows, range, row => row.ticketCreatedAt);
  const data = buckets.map(bucket => ({
    month: bucket.startDate,
    label: bucket.label,
    supportWithinPct: withinTarget(bucket.items, "supportWithinPct"),
    factoryWithinPct: withinTarget(bucket.items, "factoryWithinPct"),
    totalWithinPct: withinTarget(bucket.items, "totalWithinPct"),
  }));
  return { grain, buckets, data };
}
