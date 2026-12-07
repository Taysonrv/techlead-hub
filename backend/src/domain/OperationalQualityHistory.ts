import { normalizeOperationalText } from "./OperationalLifecycleRules";
import { qualityClientKey, qualityOwnerKey } from "./OperationalQualityEvidence";
import { weeklyQualityIssues } from "./WeeklyQualityRules";

export const operationalQualityHistoryScope = "SIMER_PRODUCTION_QUALITY_DAILY_V2";
export const criticalQualityIssues = ["ticketClosedTaskOpen", "ticketOpenTaskWithoutDelivery", "danglingTaskTickets", "firstResponseOverdue"] as const;

type Dimensions = { clients: string[]; users: string[]; types: string[] };
type Cell = Dimensions & { issue: string; count: number };

const tokens = (values: readonly (string | null | undefined)[], normalize: (value: string | null | undefined) => string) =>
  [...new Set(values.map(normalize).filter(Boolean))].sort();

export function qualityDimensions({ clients, users, types }: { clients: (string | null | undefined)[]; users: (string | null | undefined)[]; types: (string | null | undefined)[] }): Dimensions {
  return { clients: tokens(clients, qualityClientKey), users: tokens(users, qualityOwnerKey), types: tokens(types, normalizeOperationalText) };
}

export function matchesQualityScope(candidate: Dimensions, filters: Dimensions) {
  return (["clients", "users", "types"] as const).every(key => !filters[key].length || filters[key].some(value => candidate[key].includes(value)));
}

export function qualityHistoryCells(occurrences: Readonly<Record<string, readonly { dimensions: Dimensions }[]>>) {
  const cells = new Map<string, Cell>();
  for (const issue of weeklyQualityIssues) {
    for (const { dimensions } of occurrences[issue] ?? []) {
      const key = JSON.stringify([issue, dimensions]);
      const cell = cells.get(key);
      if (cell) cell.count++;
      else cells.set(key, { ...dimensions, issue, count: 1 });
    }
  }
  return [...cells.values()];
}

export function qualityTrendPoint(snapshot: { snapshotDate: Date; metrics: unknown }, filters: Dimensions) {
  const metrics = snapshot.metrics as { cells?: Cell[] } | null;
  let total = 0;
  let critical = 0;
  for (const cell of metrics?.cells ?? []) {
    if (!matchesQualityScope(cell, filters)) continue;
    total += cell.count;
    if (criticalQualityIssues.some(issue => issue === cell.issue)) critical += cell.count;
  }
  return { date: snapshot.snapshotDate.toISOString().slice(0, 10), total, critical };
}
