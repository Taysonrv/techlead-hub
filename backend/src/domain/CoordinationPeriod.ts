const brasiliaOffsetMs = 3 * 3_600_000;
const dayMs = 86_400_000;

export function coordinationDateBoundary(value: string | undefined, endOfDay = false) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const start = Date.parse(`${value}T03:00:00.000Z`);
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== value) return null;
  return new Date(start + (endOfDay ? dayMs - 1 : 0));
}

export function coordinationDayKey(date: Date) {
  return new Date(date.getTime() - brasiliaOffsetMs).toISOString().slice(0, 10);
}

export function coordinationMonthKey(date: Date) {
  return coordinationDayKey(date).slice(0, 7);
}

/** Count today once and include the entire first business date. */
export function coordinationRollingStart(days: number, now = new Date()) {
  const count = Number.isFinite(days) ? Math.max(1, Math.trunc(days)) : 1;
  const today = coordinationDateBoundary(coordinationDayKey(now))!;
  return new Date(today.getTime() - (count - 1) * dayMs);
}

export function coordinationMonthStart(months: number, now = new Date()) {
  const first = coordinationDateBoundary(coordinationMonthKey(now) + "-01")!;
  const count = Number.isFinite(months) ? Math.max(1, Math.trunc(months)) : 1;
  first.setUTCMonth(first.getUTCMonth() - count + 1);
  return first;
}
